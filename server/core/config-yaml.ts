// Comment-preserving edits of the YAML configuration files.
//
// profile.yml and portals.yml are long, hand-maintained and mostly comments.
// A form save must change only the lines of the fields that changed, so this
// module never re-serializes a file from plain data. It works in three steps:
//
//   1. Parse the text into a YAML Document and apply the edits to the node
//      tree (existing nodes keep their comments and quoting style).
//   2. Print the edited document. The printer normalizes some formatting
//      (comment alignment, indentation of trailing comments), so the printed
//      text is NOT what gets saved.
//   3. Three-way merge: base = the printer's version of the ORIGINAL document,
//      ours = the printer's version of the EDITED document, theirs = the
//      original text. The result is the original text with only the edited
//      lines replaced. It is then parsed again and must hold exactly the data
//      of the edited document, otherwise the printer's version is used.
import {
  Document, Pair, Scalar, YAMLMap, YAMLSeq, isMap, isScalar, isSeq, parseDocument,
} from 'yaml';
import { HttpError } from './paths.ts';

export type PathSeg = string | number;

export type ConfigOp =
  /** Set a value. Scalars keep the existing node; missing parents are created. */
  | { op: 'set'; path: PathSeg[]; value: unknown }
  /** Remove a key. Parent mappings left empty are removed too unless prune is false. */
  | { op: 'delete'; path: PathSeg[]; prune?: boolean }
  /** Make a list of plain values equal to `value`, keeping the nodes (and comments) of entries that stay. */
  | { op: 'list'; path: PathSeg[]; value: Array<string | number | boolean> }
  /** Insert an entry into a list (created when missing). */
  | { op: 'insert'; path: PathSeg[]; index?: number; value: unknown }
  /** Remove one list entry; the path ends with its index. */
  | { op: 'remove'; path: PathSeg[] }
  /** Move a list entry. */
  | { op: 'move'; path: PathSeg[]; from: number; to: number };

/** Preferred key order per mapping: "" for the root, "a.b" for nested, "*" for any list index. */
export type OrderHints = Record<string, string[]>;

const PRINT = { lineWidth: 0, minContentWidth: 0, flowCollectionPadding: false } as const;
const MAX_OPS = 3000;
const MAX_PATH = 8;
const MAX_VALUE_BYTES = 64 * 1024;

// ---- input validation ---------------------------------------------------------

function bad(message: string): never {
  throw new HttpError(400, 'bad_op', message);
}

function checkPath(path: unknown): PathSeg[] {
  if (!Array.isArray(path) || path.length === 0 || path.length > MAX_PATH) bad('Each change needs a path of 1 to 8 steps.');
  for (const seg of path) {
    if (typeof seg === 'number') {
      if (!Number.isInteger(seg) || seg < 0 || seg > 100_000) bad('A list position must be a whole number.');
    } else if (typeof seg === 'string') {
      if (!seg || seg.length > 200 || seg === '__proto__' || seg === 'constructor' || seg === 'prototype' || /[\0\r\n]/.test(seg)) bad('Invalid key in path.');
    } else bad('Path steps must be keys or list positions.');
  }
  return path as PathSeg[];
}

function checkValue(value: unknown, depth = 0): void {
  if (depth > 6) bad('The value is nested too deeply.');
  if (typeof value === 'string') {
    if (value.includes('\0')) bad('The value contains an invalid character.');
    return;
  }
  if (typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) bad('Numbers must be finite.');
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) checkValue(item, depth + 1);
    return;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [k, v] of Object.entries(value)) {
      if (!k || k === '__proto__' || /[\0\r\n]/.test(k)) bad('Invalid key in value.');
      checkValue(v, depth + 1);
    }
    return;
  }
  bad('Values must be text, numbers, yes/no, lists or mappings.');
}

/** Validate a request body's ops and order hints. Throws HttpError(400). */
export function parseOps(rawOps: unknown, rawOrder: unknown): { ops: ConfigOp[]; order: OrderHints } {
  if (!Array.isArray(rawOps) || rawOps.length === 0) bad('No changes were sent.');
  if (rawOps.length > MAX_OPS) bad('Too many changes in one save.');
  const ops: ConfigOp[] = [];
  for (const raw of rawOps as any[]) {
    if (!raw || typeof raw !== 'object') bad('Malformed change.');
    const path = checkPath(raw.path);
    switch (raw.op) {
      case 'set':
      case 'insert': {
        if (raw.value === undefined || raw.value === null) bad('A value is required.');
        checkValue(raw.value);
        if (Buffer.byteLength(JSON.stringify(raw.value), 'utf8') > MAX_VALUE_BYTES) bad('That value is too large.');
        if (raw.op === 'set') ops.push({ op: 'set', path, value: raw.value });
        else {
          if (raw.index !== undefined && (!Number.isInteger(raw.index) || raw.index < 0)) bad('Invalid list position.');
          ops.push({ op: 'insert', path, index: raw.index, value: raw.value });
        }
        break;
      }
      case 'list': {
        if (!Array.isArray(raw.value) || raw.value.length > 5000) bad('A list of values is required.');
        for (const item of raw.value) {
          if (!['string', 'number', 'boolean'].includes(typeof item)) bad('List entries must be plain values.');
          checkValue(item);
        }
        if (Buffer.byteLength(JSON.stringify(raw.value), 'utf8') > 4 * MAX_VALUE_BYTES) bad('That list is too large.');
        ops.push({ op: 'list', path, value: raw.value });
        break;
      }
      case 'delete':
        ops.push({ op: 'delete', path, prune: raw.prune !== false });
        break;
      case 'remove':
        if (typeof path[path.length - 1] !== 'number') bad('Removing a list entry needs its position.');
        ops.push({ op: 'remove', path });
        break;
      case 'move':
        if (!Number.isInteger(raw.from) || !Number.isInteger(raw.to) || raw.from < 0 || raw.to < 0) bad('Invalid move.');
        ops.push({ op: 'move', path, from: raw.from, to: raw.to });
        break;
      default:
        bad(`Unknown change type: ${String(raw.op)}`);
    }
  }
  const order: OrderHints = {};
  if (rawOrder && typeof rawOrder === 'object' && !Array.isArray(rawOrder)) {
    const entries = Object.entries(rawOrder as Record<string, unknown>);
    if (entries.length > 400) bad('Too many ordering hints.');
    for (const [key, list] of entries) {
      if (key.length > 400 || !Array.isArray(list) || list.length > 400) continue;
      order[key] = list.filter((k): k is string => typeof k === 'string' && k.length <= 200);
    }
  }
  return { ops, order };
}

// ---- reading ------------------------------------------------------------------

export type ParsedConfig = { data: unknown; error: string | null };

function normalizeEol(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

/** Plain data of a YAML file, or the first syntax error. */
export function readYaml(text: string): ParsedConfig {
  const doc = parseDocument(normalizeEol(text), { prettyErrors: true });
  if (doc.errors.length) {
    const first = doc.errors[0];
    const line = first.linePos?.[0]?.line;
    return { data: null, error: `${line ? `Line ${line}: ` : ''}${first.message.split('\n')[0]}` };
  }
  try {
    return { data: doc.toJS() ?? null, error: null };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : String(err) };
  }
}

// ---- node helpers -------------------------------------------------------------

function orderKey(path: PathSeg[]): string {
  return path.map((s) => (typeof s === 'number' ? '*' : s)).join('.');
}

function keyOf(pair: Pair): string {
  const k: any = pair.key;
  return isScalar(k) ? String(k.value) : String(k);
}

function findPair(map: YAMLMap, key: string): Pair | undefined {
  return map.items.find((p) => keyOf(p) === key) as Pair | undefined;
}

type QuoteType = Scalar['type'];

/** The quoting most string values in a collection use. */
function dominantStyle(nodes: unknown[]): QuoteType | undefined {
  const count = new Map<string, number>();
  for (const n of nodes) {
    if (isScalar(n) && typeof n.value === 'string' && n.type && n.type !== 'BLOCK_LITERAL' && n.type !== 'BLOCK_FOLDED') {
      count.set(n.type, (count.get(n.type) ?? 0) + 1);
    }
  }
  let best: string | undefined;
  for (const [type, n] of count) if (!best || n > (count.get(best) ?? 0)) best = type;
  return best as QuoteType | undefined;
}

function collectStrings(node: unknown, out: unknown[], limit = 400): void {
  if (out.length >= limit) return;
  if (isScalar(node)) out.push(node);
  else if (isMap(node)) for (const p of node.items) collectStrings(p.value, out, limit);
  else if (isSeq(node)) for (const i of node.items) collectStrings(i, out, limit);
}

const SIMPLE_TOKEN = /^[A-Za-z0-9_./-]+$/;

type Ctx = { doc: Document; order: OrderHints; docStyle: QuoteType | undefined };

/** Build a node for new data, quoting strings the way the file already does. */
function makeNode(ctx: Ctx, value: unknown, style: QuoteType | undefined, like?: unknown): any {
  if (typeof value === 'string') {
    const s = new Scalar(value);
    const chosen = style ?? (SIMPLE_TOKEN.test(value) ? undefined : ctx.docStyle);
    if (chosen && !value.includes('\n')) s.type = chosen;
    return s;
  }
  if (Array.isArray(value)) {
    const seq = new YAMLSeq();
    const sibling = isSeq(like) ? like : null;
    const itemStyle = sibling ? dominantStyle(sibling.items) : style;
    if (sibling?.flow) seq.flow = true;
    for (const item of value) seq.items.push(makeNode(ctx, item, itemStyle));
    return seq;
  }
  if (value && typeof value === 'object') {
    const map = new YAMLMap();
    const sibling = isMap(like) ? like : null;
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined || v === null) continue;
      const twin = sibling ? findPair(sibling, k)?.value : undefined;
      const twinStyle = isScalar(twin) && typeof twin.value === 'string' ? twin.type : undefined;
      map.items.push(new Pair(new Scalar(k), makeNode(ctx, v, twinStyle ?? (sibling ? undefined : style), twin)));
    }
    return map;
  }
  return new Scalar(value);
}

/**
 * Split a comment after the commented-out example of `key` ("# key: value"
 * plus its indented continuation lines). Returns null when the comment does
 * not document that key.
 */
function splitAtExample(comment: string | null | undefined, key: string): [string, string | undefined, boolean] | null {
  if (!comment) return null;
  const re = new RegExp(`^ ?${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:( |$)`);
  const lines = comment.split('\n');
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (re.test(lines[i])) {
      at = i;
      break;
    }
  }
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && /^ {2,}\S/.test(lines[end])) end++;
  let rest = end;
  while (rest < lines.length && lines[rest] === '') rest++;
  const tail = lines.slice(rest).join('\n');
  return [lines.slice(0, end).join('\n'), tail === '' ? undefined : tail, rest > end];
}

/**
 * The example files document every optional setting as a commented-out block.
 * A new key is written right below its own block, so the file reads the way a
 * person would have edited it by hand. Returns false when the file has no such
 * block for the key.
 */
function placeAtExample(ctx: Ctx, map: YAMLMap, isRoot: boolean, pair: Pair): boolean {
  const key = keyOf(pair);
  const keyNode = pair.key as Scalar;
  type Slot = { holder: any; prop: 'commentBefore' | 'comment'; kind: 'before' | 'after' | 'trailing'; index: number };
  const slots: Slot[] = [];
  if (isRoot) slots.push({ holder: ctx.doc, prop: 'commentBefore', kind: 'before', index: 0 });
  slots.push({ holder: map, prop: 'commentBefore', kind: 'before', index: 0 });
  map.items.forEach((p, i) => {
    slots.push({ holder: p.key, prop: 'commentBefore', kind: 'before', index: i });
    let x: any = p.value;
    while (isMap(x) || isSeq(x)) {
      slots.push({ holder: x, prop: 'comment', kind: 'after', index: i });
      const lastItem: any = x.items[x.items.length - 1];
      x = isMap(x) ? lastItem?.value : lastItem;
    }
  });
  slots.push({ holder: map, prop: 'comment', kind: 'trailing', index: map.items.length });
  if (isRoot) slots.push({ holder: ctx.doc, prop: 'comment', kind: 'trailing', index: map.items.length });
  for (let s = slots.length - 1; s >= 0; s--) {
    const slot = slots[s];
    if (!slot.holder || typeof slot.holder !== 'object') continue;
    const split = splitAtExample(slot.holder[slot.prop], key);
    if (!split) continue;
    const [head, tail, gap] = split;
    // Top-level blocks are set apart by blank lines; nested keys sit right
    // under their example. A comment that ends in "\n" prints a blank line.
    const above = isRoot ? `${head}\n` : head;
    if (slot.kind === 'before') {
      const next: any = map.items[slot.index]?.key;
      if (slot.holder === next) {
        keyNode.commentBefore = above;
        if (next.spaceBefore) keyNode.spaceBefore = true;
        next.commentBefore = tail;
        next.spaceBefore = isRoot || (gap && tail !== undefined) ? true : undefined;
      } else {
        // The comment that opens the document (or the mapping) is printed with
        // its own blank line after it.
        const opensDoc = slot.holder === ctx.doc;
        slot.holder[slot.prop] = head;
        if (next && typeof next === 'object') {
          if (tail !== undefined) next.commentBefore = `${tail}${opensDoc ? '\n' : ''}${next.commentBefore ? `\n${next.commentBefore}` : ''}`;
          if (isRoot || (gap && tail !== undefined)) next.spaceBefore = true;
        }
      }
      map.items.splice(slot.index, 0, pair);
    } else if (slot.kind === 'after') {
      slot.holder[slot.prop] = head;
      if (isRoot) keyNode.spaceBefore = true;
      const next: any = map.items[slot.index + 1]?.key;
      if (next && typeof next === 'object') {
        if (tail !== undefined) {
          next.commentBefore = `${tail}${next.spaceBefore ? '\n' : ''}${next.commentBefore ? `\n${next.commentBefore}` : ''}`;
        }
        if (isRoot || (gap && tail !== undefined)) next.spaceBefore = true;
      } else if (tail !== undefined) {
        map.comment = `${isRoot || gap ? '\n' : ''}${tail}${map.comment ? `\n\n${map.comment}` : ''}`;
      }
      map.items.splice(slot.index + 1, 0, pair);
    } else {
      // A closing comment: the part up to the example moves above the new key,
      // the rest stays the closing comment.
      keyNode.commentBefore = above;
      if (isRoot) keyNode.spaceBefore = true;
      // The document's closing comment is printed after a blank line of its own.
      slot.holder[slot.prop] = tail === undefined ? null : `${slot.holder !== ctx.doc && (isRoot || gap) ? '\n' : ''}${tail}`;
      map.items.push(pair);
    }
    return true;
  }
  return false;
}

/** Add a key to a mapping: below its documented example, else where the documented key order suggests. */
function insertPair(ctx: Ctx, map: YAMLMap, mapPath: PathSeg[], key: string, node: unknown): void {
  const keyNode = new Scalar(key);
  const pair = new Pair(keyNode, node);
  const isRoot = mapPath.length === 0;
  if (placeAtExample(ctx, map, isRoot, pair)) return;
  if (isRoot) {
    // An undocumented top-level setting goes to the end of the file, never
    // between another setting and the comment that explains it.
    if (map.items.length > 0) keyNode.spaceBefore = true;
    map.items.push(pair);
    return;
  }
  const hint = ctx.order[orderKey(mapPath)];
  let at = map.items.length;
  if (hint) {
    const idx = hint.indexOf(key);
    if (idx >= 0) {
      let placed = false;
      for (let i = idx - 1; i >= 0 && !placed; i--) {
        const pos = map.items.findIndex((p) => keyOf(p as Pair) === hint[i]);
        if (pos >= 0) {
          at = pos + 1;
          placed = true;
        }
      }
      for (let i = idx + 1; i < hint.length && !placed; i++) {
        const pos = map.items.findIndex((p) => keyOf(p as Pair) === hint[i]);
        if (pos >= 0) {
          at = pos;
          placed = true;
        }
      }
    }
  }
  map.items.splice(at, 0, pair);
}

/** Walk to the collection that holds the last path step, creating mappings on the way when asked. */
function parentOf(ctx: Ctx, path: PathSeg[], create: boolean): { parent: any; last: PathSeg } | null {
  let node: any = ctx.doc.contents;
  if (!node || (isScalar(node) && (node.value === null || node.value === ''))) {
    if (!create) return null;
    node = new YAMLMap();
    ctx.doc.contents = node;
  }
  for (let i = 0; i < path.length - 1; i++) {
    const seg = path[i];
    let next: any;
    if (typeof seg === 'number') {
      if (!isSeq(node)) throw new HttpError(409, 'shape', `"${path.slice(0, i).join('.')}" is not a list in the file. Edit it in the Advanced tab.`);
      next = node.items[seg];
      if (next === undefined) throw new HttpError(409, 'shape', 'That list entry is no longer there. Reload and try again.');
    } else {
      if (!isMap(node)) throw new HttpError(409, 'shape', `"${path.slice(0, i).join('.') || 'The file'}" is not a mapping in the file. Edit it in the Advanced tab.`);
      const pair = findPair(node, seg);
      next = pair?.value;
      const empty = next === undefined || next === null || (isScalar(next) && (next.value === null || next.value === ''));
      if (empty) {
        if (!create) return null;
        next = typeof path[i + 1] === 'number' ? new YAMLSeq() : new YAMLMap();
        if (pair) pair.value = next;
        else insertPair(ctx, node, path.slice(0, i), seg, next);
      }
    }
    node = next;
  }
  return { parent: node, last: path[path.length - 1] };
}

function getNode(ctx: Ctx, path: PathSeg[]): any {
  const at = parentOf(ctx, path, false);
  if (!at) return undefined;
  if (typeof at.last === 'number') return isSeq(at.parent) ? at.parent.items[at.last] : undefined;
  return isMap(at.parent) ? findPair(at.parent, at.last)?.value : undefined;
}

function joinComment(a: string | null | undefined, b: string | null | undefined): string | undefined {
  if (a && b) return `${a}\n${b}`;
  return a || b || undefined;
}

// ---- operations ---------------------------------------------------------------

function opSet(ctx: Ctx, path: PathSeg[], value: unknown): void {
  const at = parentOf(ctx, path, true)!;
  const { parent, last } = at;
  if (typeof last === 'number') {
    if (!isSeq(parent)) throw new HttpError(409, 'shape', `"${path.slice(0, -1).join('.')}" is not a list in the file.`);
    const existing: any = parent.items[last];
    if (existing === undefined) throw new HttpError(409, 'shape', 'That list entry is no longer there. Reload and try again.');
    if (isScalar(existing) && (value === null || typeof value !== 'object')) existing.value = value;
    else parent.items[last] = makeNode(ctx, value, dominantStyle(parent.items), existing);
    return;
  }
  if (!isMap(parent)) throw new HttpError(409, 'shape', `"${path.slice(0, -1).join('.') || 'The file'}" is not a mapping in the file. Edit it in the Advanced tab.`);
  const pair = findPair(parent, last);
  const scalarValue = typeof value !== 'object';
  if (pair) {
    const existing: any = pair.value;
    if (isScalar(existing) && scalarValue) {
      existing.value = value;
      // A value that was empty (`key:`) has no style of its own yet.
      if (typeof value === 'string' && !existing.type && !SIMPLE_TOKEN.test(value)) {
        const style = dominantStyle(parent.items.map((p) => p.value)) ?? ctx.docStyle;
        if (style) existing.type = style;
      }
    } else {
      const node = makeNode(ctx, value, dominantStyle(parent.items.map((p) => p.value)), existing);
      if (existing && typeof existing === 'object') {
        if (existing.comment && !node.comment) node.comment = existing.comment;
        if (existing.commentBefore && !node.commentBefore) node.commentBefore = existing.commentBefore;
      }
      pair.value = node;
    }
    return;
  }
  const siblings = parent.items.map((p) => p.value);
  const node = makeNode(ctx, value, dominantStyle(siblings));
  insertPair(ctx, parent, path.slice(0, -1), last, node);
}

function opDelete(ctx: Ctx, path: PathSeg[], prune: boolean): void {
  const at = parentOf(ctx, path, false);
  if (!at) return;
  const { parent, last } = at;
  if (typeof last === 'number') {
    removeItem(ctx, path);
    return;
  }
  if (!isMap(parent)) return;
  const idx = parent.items.findIndex((p) => keyOf(p as Pair) === last);
  if (idx < 0) return;
  const [gone] = parent.items.splice(idx, 1);
  // Comments around a key mostly document its optional neighbours (the
  // commented-out examples), so they stay in the file when the key goes.
  const kept: string[] = [];
  const goneKey: any = gone.key;
  if (goneKey?.commentBefore) kept.push(goneKey.commentBefore);
  let x: any = gone.value;
  while (isMap(x) || isSeq(x)) {
    if (x.comment) kept.push(x.comment);
    const lastItem: any = x.items[x.items.length - 1];
    x = isMap(x) ? lastItem?.value : lastItem;
  }
  if (kept.length) {
    const text = kept.join('\n');
    const next: any = parent.items[idx]?.key;
    if (next && typeof next === 'object') {
      next.commentBefore = `${text}${next.spaceBefore ? '\n' : ''}${next.commentBefore ? `\n${next.commentBefore}` : ''}`;
      if (goneKey?.spaceBefore) next.spaceBefore = true;
    } else {
      parent.comment = `${goneKey?.spaceBefore ? '\n' : ''}${text}${parent.comment ? `\n${parent.comment}` : ''}`;
    }
  }
  // A mapping with nothing left in it is noise (`style: {}`): remove it too.
  if (prune && parent.items.length === 0 && path.length > 1 && typeof path[path.length - 2] === 'string') {
    if (parent.comment) {
      // Hand its comments to the pair that is about to be removed, so they survive.
      const holder = parentOf(ctx, path.slice(0, -1), false);
      const own = holder && isMap(holder.parent) ? (findPair(holder.parent, String(holder.last))?.key as any) : null;
      if (own) own.commentBefore = own.commentBefore ? `${own.commentBefore}\n${parent.comment}` : parent.comment;
      parent.comment = undefined;
    }
    opDelete(ctx, path.slice(0, -1), true);
  }
}

/**
 * Remove a list entry. A comment that sits directly above a mapping entry
 * belongs to it and goes with it; comment paragraphs separated from it by a
 * blank line are section headings and stay.
 */
function removeItem(ctx: Ctx, path: PathSeg[]): void {
  const at = parentOf(ctx, path, false);
  if (!at || !isSeq(at.parent) || typeof at.last !== 'number') return;
  const seq = at.parent;
  const item: any = seq.items[at.last];
  if (item === undefined) throw new HttpError(409, 'shape', 'That list entry is no longer there. Reload and try again.');
  let keep: string | undefined;
  const before: string | undefined = item?.commentBefore ?? undefined;
  if (before) {
    // A comment that ends with a blank line is stored with a trailing newline.
    if (isScalar(item) || before.endsWith('\n')) keep = before;
    else {
      const cut = before.lastIndexOf('\n\n');
      if (cut >= 0) keep = before.slice(0, cut + 1);
    }
  }
  seq.items.splice(at.last, 1);
  if (keep !== undefined) {
    const next: any = seq.items[at.last];
    if (next && typeof next === 'object') {
      next.commentBefore = next.commentBefore ? `${keep}\n${next.commentBefore}` : keep;
      if (item.spaceBefore) next.spaceBefore = true;
    } else {
      seq.comment = joinComment(keep.replace(/\n+$/, ''), seq.comment);
    }
  }
}

function scalarKey(value: unknown): string {
  return `${typeof value}:${String(value)}`;
}

function opList(ctx: Ctx, path: PathSeg[], value: Array<string | number | boolean>): void {
  const existing = getNode(ctx, path);
  if (!isSeq(existing)) {
    opSet(ctx, path, value);
    return;
  }
  const seq = existing;
  const oldKeys = seq.items.map((n: any, i) => (isScalar(n) ? scalarKey(n.value) : `node:${i}`));
  const newKeys = value.map(scalarKey);
  // Longest common subsequence: entries that stay keep their node, and with it
  // the comments above them.
  const n = oldKeys.length;
  const m = newKeys.length;
  const table: Uint32Array[] = [];
  for (let i = 0; i <= n; i++) table.push(new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = oldKeys[i] === newKeys[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const style = dominantStyle(seq.items);
  const out: any[] = [];
  let carry: string | undefined;
  let carrySpace = false;
  let i = 0;
  let j = 0;
  const adopt = (node: any) => {
    if (carry !== undefined && node && typeof node === 'object') {
      node.commentBefore = node.commentBefore ? `${carry}\n${node.commentBefore}` : carry;
      if (carrySpace) node.spaceBefore = true;
      carry = undefined;
      carrySpace = false;
    }
    out.push(node);
  };
  while (i < n || j < m) {
    if (i < n && j < m && oldKeys[i] === newKeys[j]) {
      adopt(seq.items[i]);
      i++;
      j++;
    } else if (j < m && (i >= n || table[i][j + 1] >= table[i + 1][j])) {
      adopt(makeNode(ctx, value[j], style));
      j++;
    } else {
      const gone: any = seq.items[i];
      if (gone && typeof gone === 'object' && gone.commentBefore) {
        carry = carry !== undefined ? `${carry}\n${gone.commentBefore}` : gone.commentBefore;
        if (gone.spaceBefore) carrySpace = true;
      }
      i++;
    }
  }
  if (carry !== undefined) seq.comment = joinComment(carry, seq.comment);
  seq.items = out;
}

function opInsert(ctx: Ctx, path: PathSeg[], index: number | undefined, value: unknown): void {
  let seq = getNode(ctx, path);
  if (!isSeq(seq)) {
    if (seq !== undefined && !(isScalar(seq) && (seq.value === null || seq.value === ''))) {
      throw new HttpError(409, 'shape', `"${path.join('.')}" is not a list in the file. Edit it in the Advanced tab.`);
    }
    opSet(ctx, path, [value]);
    return;
  }
  const like = seq.items.find((n) => isMap(n)) ?? seq.items[0];
  const node = makeNode(ctx, value, dominantStyle(seq.items), like);
  // Entries separated by blank lines stay separated.
  if (seq.items.length > 1 && seq.items.slice(1).every((n: any) => n && typeof n === 'object' && n.spaceBefore)) node.spaceBefore = true;
  const at = index === undefined ? seq.items.length : Math.min(index, seq.items.length);
  seq.items.splice(at, 0, node);
}

function opMove(ctx: Ctx, path: PathSeg[], from: number, to: number): void {
  const seq = getNode(ctx, path);
  if (!isSeq(seq) || from >= seq.items.length || to >= seq.items.length) throw new HttpError(409, 'shape', 'That list changed. Reload and try again.');
  const [node] = seq.items.splice(from, 1);
  seq.items.splice(to, 0, node);
}

// ---- line diff and three-way merge --------------------------------------------

type Hunk = { a1: number; a2: number; b1: number; b2: number };

/** Myers diff over lines. Returns null when the texts differ too much to be worth merging. */
function diffLines(a: string[], b: string[], maxD = 6000): Hunk[] | null {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (n === 0 && m === 0) return [];
  if (n === 0 || m === 0) return [{ a1: start, a2: endA, b1: start, b2: endB }];
  const max = Math.min(n + m, maxD);
  const offset = max;
  let v = new Int32Array(2 * max + 2);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(offset - d, offset + d + 1));
    const next = v;
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && next[offset + k - 1] < next[offset + k + 1])) x = next[offset + k + 1];
      else x = next[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[start + x] === b[start + y]) {
        x++;
        y++;
      }
      next[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
    if (found >= 0) break;
    v = next;
  }
  if (found < 0) return null;
  // Walk back through the recorded frontiers to recover the edit script.
  const edits: Array<{ x: number; y: number; del: boolean }> = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const row = trace[d];
    const at = (k: number) => row[k + d];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
    }
    if (down) {
      y--;
      edits.push({ x, y, del: false });
    } else {
      x--;
      edits.push({ x, y, del: true });
    }
  }
  edits.reverse();
  const hunks: Hunk[] = [];
  for (const e of edits) {
    const lastHunk = hunks[hunks.length - 1];
    const ax = start + e.x;
    const by = start + e.y;
    if (lastHunk && lastHunk.a2 === ax && lastHunk.b2 === by) {
      if (e.del) lastHunk.a2++;
      else lastHunk.b2++;
    } else {
      hunks.push(e.del ? { a1: ax, a2: ax + 1, b1: by, b2: by } : { a1: ax, a2: ax, b1: by, b2: by + 1 });
    }
  }
  return hunks;
}

function overlaps(p: Hunk, s: number, e: number): boolean {
  if (p.a1 === p.a2) return s === e ? false : p.a1 > s && p.a1 < e; // an insertion collides only strictly inside a change
  if (s === e) return s > p.a1 && s < p.a2;
  return p.a1 < e && s < p.a2;
}

/**
 * base -> ours carries the intended edits, base -> theirs carries formatting
 * only. Where both touch the same lines, ours wins.
 */
function merge3(base: string[], ours: string[], theirs: string[]): string[] | null {
  const ho = diffLines(base, ours);
  const ht = diffLines(base, theirs);
  if (!ho || !ht) return null;
  const out: string[] = [];
  let pos = 0;
  let io = 0;
  let it = 0;
  while (io < ho.length || it < ht.length) {
    const first = it >= ht.length || (io < ho.length && ho[io].a1 <= ht[it].a1) ? ho[io] : ht[it];
    let s = first.a1;
    let e = first.a2;
    const mine: Hunk[] = [];
    const yours: Hunk[] = [];
    if (first === ho[io]) mine.push(ho[io++]);
    else yours.push(ht[it++]);
    for (let grew = true; grew; ) {
      grew = false;
      while (io < ho.length && overlaps(ho[io], s, e)) {
        mine.push(ho[io]);
        s = Math.min(s, ho[io].a1);
        e = Math.max(e, ho[io].a2);
        io++;
        grew = true;
      }
      while (it < ht.length && overlaps(ht[it], s, e)) {
        yours.push(ht[it]);
        s = Math.min(s, ht[it].a1);
        e = Math.max(e, ht[it].a2);
        it++;
        grew = true;
      }
    }
    for (let i = pos; i < s; i++) out.push(theirs[lineIn(ht, i)]);
    const side = mine.length ? mine : yours;
    const from = mine.length ? ours : theirs;
    const b1 = side[0].b1 - (side[0].a1 - s);
    const b2 = side[side.length - 1].b2 + (e - side[side.length - 1].a2);
    if (mine.length && yours.length) {
      // Both sides touched these lines. Ours wins, but an end-of-line comment
      // keeps the column it was aligned to in the original.
      const t1 = yours[0].b1 - (yours[0].a1 - s);
      const t2 = yours[yours.length - 1].b2 + (e - yours[yours.length - 1].a2);
      const same = b2 - b1 === t2 - t1;
      for (let i = b1; i < b2; i++) out.push(same ? realign(ours[i], theirs[t1 + (i - b1)]) : ours[i]);
    } else {
      for (let i = b1; i < b2; i++) out.push(from[i]);
    }
    pos = e;
  }
  for (let i = pos; i < base.length; i++) out.push(theirs[lineIn(ht, i)]);
  return out;
}

/** Put the end-of-line comment of `line` back at the column it had in `model`, when both carry the same comment. */
function realign(line: string, model: string): string {
  const a = /^(.*?\S)(\s+)(#\s.*)$/.exec(line);
  const b = /^(.*?\S)(\s+)(#\s.*)$/.exec(model);
  if (!a || !b || a[3] !== b[3] || /^\s*#/.test(line)) return line;
  const column = b[1].length + b[2].length;
  return a[1] + ' '.repeat(Math.max(1, column - a[1].length)) + a[3];
}

/** Index in `theirs` of an unchanged base line. */
function lineIn(hunks: Hunk[], baseLine: number): number {
  let shift = 0;
  for (const h of hunks) {
    if (h.a2 > baseLine) break;
    shift += h.b2 - h.b1 - (h.a2 - h.a1);
  }
  return baseLine + shift;
}

function sameData(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---- entry point --------------------------------------------------------------

export type ApplyResult = {
  text: string;
  changed: boolean;
  /** False when the minimal merge could not be used and the whole file was reformatted. */
  minimal: boolean;
  data: unknown;
};

/**
 * Apply edits to YAML text. Comments, key order, blank lines and quoting of
 * everything that was not edited are kept.
 */
export function applyOps(source: string, ops: ConfigOp[], order: OrderHints = {}): ApplyResult {
  const original = normalizeEol(source);
  const doc = parseDocument(original, { prettyErrors: true });
  if (doc.errors.length) {
    const first = doc.errors[0];
    const line = first.linePos?.[0]?.line;
    throw new HttpError(422, 'invalid_syntax', `The file has a syntax error${line ? ` on line ${line}` : ''} (${first.message.split('\n')[0]}). Fix it in the Advanced tab first.`);
  }
  if (doc.contents && !isMap(doc.contents) && !(isScalar(doc.contents) && (doc.contents.value === null || doc.contents.value === ''))) {
    throw new HttpError(422, 'not_a_mapping', 'The file does not hold a list of settings. Fix it in the Advanced tab first.');
  }
  const baseText = doc.toString(PRINT);
  const before = doc.toJS();
  const strings: unknown[] = [];
  collectStrings(doc.contents, strings);
  const ctx: Ctx = { doc, order, docStyle: dominantStyle(strings) };
  for (const op of ops) {
    switch (op.op) {
      case 'set': opSet(ctx, op.path, op.value); break;
      case 'delete': opDelete(ctx, op.path, op.prune !== false); break;
      case 'list': opList(ctx, op.path, op.value); break;
      case 'insert': opInsert(ctx, op.path, op.index, op.value); break;
      case 'remove': removeItem(ctx, op.path); break;
      case 'move': opMove(ctx, op.path, op.from, op.to); break;
      default: break;
    }
  }
  const oursText = doc.toString(PRINT);
  const check = parseDocument(oursText);
  if (check.errors.length) throw new HttpError(500, 'print_failed', 'The change could not be written safely. Nothing was saved.');
  const after = check.toJS();
  if (sameData(before, after) && oursText === baseText) return { text: original, changed: false, minimal: true, data: before };
  let text = oursText;
  let minimal = false;
  if (original.trim() !== '') {
    const merged = merge3(baseText.split('\n'), oursText.split('\n'), original.split('\n'));
    if (merged) {
      const candidate = merged.join('\n');
      const reparsed = parseDocument(candidate);
      if (!reparsed.errors.length && sameData(reparsed.toJS(), after)) {
        text = candidate;
        minimal = true;
      }
    }
  } else minimal = true;
  if (!text.endsWith('\n')) text += '\n';
  return { text, changed: text !== original, minimal, data: after };
}
