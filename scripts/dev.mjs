#!/usr/bin/env node
// Start the app.
//
//   node scripts/dev.mjs                 dev: API server (auto-restart) + Vite
//   node scripts/dev.mjs --start         production: API server serving dist/
//   node scripts/dev.mjs --app           build if needed, start, open the browser
//   node scripts/dev.mjs --open          open the browser once the app answers
//   node scripts/dev.mjs --sandbox       use the sandbox data root (.sandbox/data)
//                                        instead of the real career-ops files
//
// Environment: CAREER_OPS_UI_PORT (API, default 4310), CAREER_OPS_UI_DEV_PORT
// (Vite, default 4311), CAREER_OPS_UI_SANDBOX (sandbox folder, default .sandbox).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const UI_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const env = { ...process.env };

if (args.has('--sandbox')) {
  const made = spawnSync(process.execPath, [path.join(UI_ROOT, 'scripts', 'make-sandbox.mjs'), '--if-missing'], { stdio: 'inherit', env });
  if (made.status !== 0) process.exit(made.status ?? 1);
  const sandbox = path.resolve(UI_ROOT, env.CAREER_OPS_UI_SANDBOX || '.sandbox');
  env.CAREER_OPS_ROOT = path.join(sandbox, 'data');
  env.CAREER_OPS_UI_STATE = path.join(sandbox, 'state');
  delete env.CAREER_OPS_DATA_DIR;
  console.log('Using SANDBOX data. Your real career-ops files are not touched.');
}

const children = [];
function run(name, argv) {
  const child = spawn(process.execPath, argv, { cwd: UI_ROOT, env, stdio: 'inherit', windowsHide: true });
  children.push(child);
  child.on('exit', (code) => {
    // One half dying leaves a broken app; stop the other half too.
    for (const other of children) if (other !== child && other.exitCode === null) other.kill();
    process.exitCode = code ?? 0;
  });
  return child;
}

/** Newest modification time under a folder (0 when it does not exist). */
function newest(dir) {
  let max = 0;
  if (!existsSync(dir)) return 0;
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = statSync(p);
    max = Math.max(max, st.isDirectory() ? newest(p) : st.mtimeMs);
  }
  return max;
}

/** Open the default browser without going through a shell. */
function openBrowser(url) {
  const [cmd, argv] = process.platform === 'win32'
    ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    spawn(cmd, argv, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => {}).unref();
  } catch {
    console.log(`Open ${url} in your browser.`);
  }
}

async function openWhenReady(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${url}/api/system/status`);
      if (res.ok) return openBrowser(url);
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`The app did not answer in time. Open ${url} yourself once it is running.`);
}

const apiPort = Number(env.CAREER_OPS_UI_PORT || 4310);
const devPort = Number(env.CAREER_OPS_UI_DEV_PORT || 4311);

if (args.has('--app')) {
  // Build when there is no build yet, or the source is newer than it.
  const built = existsSync(path.join(UI_ROOT, 'dist', 'index.html')) ? statSync(path.join(UI_ROOT, 'dist', 'index.html')).mtimeMs : 0;
  const source = Math.max(newest(path.join(UI_ROOT, 'src')), newest(path.join(UI_ROOT, 'shared')), statSync(path.join(UI_ROOT, 'index.html')).mtimeMs);
  if (source > built) {
    console.log('Building the app…');
    const build = spawnSync(process.execPath, [path.join('node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: UI_ROOT, env, stdio: 'inherit', windowsHide: true });
    if (build.status !== 0) process.exit(build.status ?? 1);
  }
  run('server', ['server/index.ts']);
  void openWhenReady(`http://127.0.0.1:${apiPort}`);
} else if (args.has('--start')) {
  if (!existsSync(path.join(UI_ROOT, 'dist', 'index.html'))) {
    console.error('No build found. Run: npm run build');
    process.exit(1);
  }
  run('server', ['server/index.ts']);
  if (args.has('--open')) void openWhenReady(`http://127.0.0.1:${apiPort}`);
} else {
  run('server', ['--watch-path=server', '--watch-path=shared', 'server/index.ts']);
  run('web', [path.join('node_modules', 'vite', 'bin', 'vite.js')]);
  if (args.has('--open')) void openWhenReady(`http://127.0.0.1:${devPort}`);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const child of children) if (child.exitCode === null) child.kill();
  });
}
