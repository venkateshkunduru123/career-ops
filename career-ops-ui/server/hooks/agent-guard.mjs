#!/usr/bin/env node
// PreToolUse guard for agent runs started by the Career Ops UI.
//
// The agent CLI calls this before every file or shell tool. It enforces, in
// code, the rules a prompt can only ask for:
//   - files are written only inside the user layer of the data root
//   - secrets (.env) are neither read nor written by an agent
//   - the only shell commands are `node <career-ops script>.mjs ...`
//
// Exit 0 lets the call continue to the CLI's own permission check.
// Exit 2 blocks it; stderr is shown to the agent as the reason.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isUserLayerPath, normalizeRel } from '../../shared/user-layer.mjs';

function block(reason) {
  process.stderr.write(`Blocked by the Career Ops UI guard: ${reason}\n`);
  process.exit(2);
}

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function real(p) {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

/** Relative path of `target` inside `root`, or null when it is outside. */
function relInside(root, target) {
  const rel = path.relative(real(root), target);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.replace(/\\/g, '/');
}

/** Resolve through symlinks on the deepest existing ancestor. */
function realTarget(abs) {
  let probe = abs;
  for (;;) {
    if (existsSync(probe)) return path.resolve(real(probe), path.relative(probe, abs));
    const parent = path.dirname(probe);
    if (parent === probe) return abs;
    probe = parent;
  }
}

function isSecretFile(abs) {
  const base = path.basename(abs).toLowerCase();
  return base === '.env' || (base.startsWith('.env.') && base !== '.env.example');
}

/**
 * Split a command line into words, refusing anything a shell would treat as
 * control syntax. Returns null when the command is not a single plain command.
 */
export function splitPlainCommand(command) {
  const words = [];
  let cur = '';
  let has = false;
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote === "'") {
      if (ch === "'") quote = null;
      else cur += ch;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      else if (ch === '$' || ch === '`') return null; // expansion inside double quotes
      else if (ch === '\\' && i + 1 < command.length && '"\\'.includes(command[i + 1])) cur += command[++i];
      else cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      has = true;
      continue;
    }
    if (ch === ' ' || ch === '\t') {
      if (has) words.push(cur);
      cur = '';
      has = false;
      continue;
    }
    // Outside quotes: no chaining, piping, redirection, substitution, globbing or newlines.
    if (';|&<>$`\n\r(){}*?~!#'.includes(ch)) return null;
    if (ch === '\\') return null;
    cur += ch;
    has = true;
  }
  if (quote) return null;
  if (has) words.push(cur);
  return words;
}

/**
 * Scripts an agent may not run even though they are career-ops scripts:
 * anything that installs code, changes the system layer, or sends data out.
 * The person runs these themselves from the UI, where each one is confirmed.
 */
const BLOCKED_SCRIPTS = {
  'update-system.mjs': 'updating career-ops is done by the person from Settings → System.',
  'plugin-install.mjs': 'installing plugins is done by the person from Settings → Plugins.',
  'install-latex-engine.mjs': 'installing software is done by the person.',
  'backup.mjs': 'backups are started by the person from Settings → System.',
  'onboard-write.mjs': 'the person edits their profile and scanner config in Settings.',
  'remember-cli.mjs': 'the agent CLI is chosen by the person in Settings.',
  'capture-server.mjs': 'starting servers is not allowed in an agent run.',
};

function scriptPolicy(rel, args) {
  if (BLOCKED_SCRIPTS[rel]) return `\`${rel}\` cannot be run by an agent: ${BLOCKED_SCRIPTS[rel]}`;
  if (rel === 'plugins.mjs') {
    const sub = (args[0] || '').toLowerCase();
    if (!['list', 'available', 'skill', 'run'].includes(sub)) {
      return 'an agent may only list plugins, read a plugin skill, or run an enabled plugin. Adding, enabling, trusting or removing plugins is done by the person in Settings → Plugins.';
    }
  }
  const lowered = args.map((a) => a.toLowerCase());
  if (rel === 'employers-gap.mjs' && lowered.includes('--send')) return 'sending data to career-ops.org is done by the person.';
  if (rel === 'hired-share.mjs' && lowered.includes('--open')) return 'opening the share page is done by the person.';
  if (rel === 'scan.mjs' && lowered.includes('--index-consent')) return 'the index consent answer is given by the person.';
  return null;
}

export function checkBash(command, { codeRoot, cwd }) {
  if (typeof command !== 'string' || !command.trim()) return 'empty command.';
  const words = splitPlainCommand(command.trim());
  if (!words || words.length < 2) {
    return 'only a single plain command of the form `node <script>.mjs [args]` is allowed (no pipes, redirects, `&&`, `cd`, or substitutions). Run the script directly from the working directory.';
  }
  const exe = path.basename(words[0]).toLowerCase().replace(/\.exe$/, '');
  if (exe !== 'node') return `\`${words[0]}\` is not allowed. Only career-ops scripts can be run: \`node <script>.mjs [args]\`.`;
  const script = words[1];
  if (script.startsWith('-')) return 'node options (such as -e, --eval, -p, --import, -r) are not allowed. Run a career-ops script file.';
  if (!/\.mjs$/i.test(script)) return 'only career-ops .mjs scripts can be run.';
  const abs = realTarget(path.resolve(cwd || codeRoot, script));
  if (relInside(codeRoot, abs) === null) return `\`${script}\` is outside the career-ops checkout.`;
  if (!existsSync(abs)) return `\`${script}\` does not exist in the career-ops checkout.`;
  const rel = relInside(codeRoot, abs);
  if (rel.startsWith('node_modules/') || rel.includes('/node_modules/')) return 'scripts inside node_modules cannot be run.';
  // This app's own scripts live inside the checkout; an agent never runs them.
  if (rel.toLowerCase().startsWith('career-ops-ui/')) return 'scripts belonging to the web app cannot be run by an agent.';
  return scriptPolicy(rel.toLowerCase(), words.slice(2));
}

export function checkWrite(filePath, { dataRoot, cwd }) {
  if (typeof filePath !== 'string' || !filePath) return 'missing file path.';
  const abs = realTarget(path.resolve(cwd || dataRoot, filePath));
  if (isSecretFile(abs)) return 'agents never write .env; the person edits secrets themselves in Settings.';
  const rel = relInside(dataRoot, abs);
  if (rel === null) return `\`${filePath}\` is outside the data folder. Write only the person's own career-ops files.`;
  const norm = normalizeRel(rel);
  if (!norm || !isUserLayerPath(norm)) {
    return `\`${rel}\` is a career-ops system file. Personalization goes in the user layer (cv.md, config/profile.yml, modes/_profile.md, modes/_custom.md, portals.yml, data/, reports/, output/, jds/, interview-prep/).`;
  }
  return null;
}

function main() {
  let guard;
  try {
    guard = JSON.parse(process.env.CAREER_OPS_UI_GUARD || '');
  } catch {
    // Only the UI's own agent runs load this hook, and they always pass the
    // guard settings. Without them there is nothing to check against, so
    // refuse rather than wave the call through.
    block('guard settings are missing for this run.');
  }
  let input;
  try {
    input = JSON.parse(readStdin());
  } catch {
    block('could not read the tool call.');
  }
  const tool = input.tool_name;
  const args = input.tool_input || {};
  const ctx = { dataRoot: guard.dataRoot, codeRoot: guard.codeRoot, cwd: input.cwd || guard.codeRoot };
  const canWrite = guard.scope === 'write';

  if (tool === 'Read') {
    const p = args.file_path;
    if (typeof p === 'string' && isSecretFile(path.resolve(ctx.cwd, p))) block('agents never read .env files.');
    process.exit(0);
  }
  if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
    if (!canWrite) block('this run is read-only. Put the result in your reply instead of writing a file.');
    const reason = checkWrite(args.file_path ?? args.notebook_path, ctx);
    if (reason) block(reason);
    process.exit(0);
  }
  if (tool === 'Bash') {
    if (!canWrite) block('this run cannot execute commands.');
    const reason = checkBash(args.command, ctx);
    if (reason) block(reason);
    process.exit(0);
  }
  process.exit(0);
}

// Run only as a hook, not when imported by tests.
const invoked = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
if (invoked && invoked === fileURLToPath(import.meta.url).toLowerCase()) {
  main();
}
