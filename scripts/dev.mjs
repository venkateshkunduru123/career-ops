#!/usr/bin/env node
// Start the app.
//
//   node scripts/dev.mjs                 dev: API server (auto-restart) + Vite
//   node scripts/dev.mjs --start         production: API server serving dist/
//   node scripts/dev.mjs --sandbox       use the sandbox data root (.sandbox/data)
//                                        instead of the real career-ops files
//
// Environment: CAREER_OPS_UI_PORT (API, default 4310), CAREER_OPS_UI_DEV_PORT
// (Vite, default 4311), CAREER_OPS_UI_SANDBOX (sandbox folder, default .sandbox).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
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

if (args.has('--start')) {
  if (!existsSync(path.join(UI_ROOT, 'dist', 'index.html'))) {
    console.error('No build found. Run: npm run build');
    process.exit(1);
  }
  run('server', ['server/index.ts']);
} else {
  run('server', ['--watch-path=server', '--watch-path=shared', 'server/index.ts']);
  run('web', [path.join('node_modules', 'vite', 'bin', 'vite.js')]);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const child of children) if (child.exitCode === null) child.kill();
  });
}
