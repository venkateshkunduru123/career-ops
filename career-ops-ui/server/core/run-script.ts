// Running career-ops scripts.
//
// Scripts are always started as `node <code root>/<script> ...args` with an
// argument ARRAY and no shell, so nothing a job posting or a form field
// contains can ever be interpreted as a command.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { childEnv, codeRoot, HttpError } from './paths.ts';
import { emit, finishJob, markRunning, onCancel } from './jobs.ts';
import { killTree } from './kill.ts';

const MAX_CAPTURE = 24 * 1024 * 1024;

export type RunOptions = {
  timeoutMs?: number;
  stdin?: string;
  env?: Record<string, string>;
  /** Working directory; defaults to the code root, which is what the scripts expect. */
  cwd?: string;
};

export type RunResult = {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
};

export function scriptPath(script: string): string {
  if (!/^[A-Za-z0-9._/-]+\.mjs$/.test(script) || script.includes('..')) {
    throw new HttpError(400, 'bad_script', `Not a script name: ${script}`);
  }
  const abs = path.resolve(codeRoot(), script);
  if (!existsSync(abs)) throw new HttpError(404, 'script_missing', `career-ops does not have ${script}. Is the checkout up to date?`);
  return abs;
}

async function start(script: string, args: string[], opts: RunOptions): Promise<ChildProcess> {
  const abs = scriptPath(script);
  for (const arg of args) {
    if (typeof arg !== 'string' || arg.includes('\0')) throw new HttpError(400, 'bad_arg', 'Invalid argument.');
  }
  return spawn(process.execPath, [abs, ...args], {
    cwd: opts.cwd ?? codeRoot(),
    env: await childEnv(opts.env),
    windowsHide: true,
    stdio: [opts.stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
}

/** Run a script to completion and capture its output. */
export async function runScript(script: string, args: string[] = [], opts: RunOptions = {}): Promise<RunResult> {
  const started = Date.now();
  const child = await start(script, args, opts);
  return await new Promise<RunResult>((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, opts.timeoutMs ?? 60_000);
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
      if (stdout.length < MAX_CAPTURE) stdout += chunk;
    });
    child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
      if (stderr.length < MAX_CAPTURE) stderr += chunk;
    });
    const done = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut, durationMs: Date.now() - started });
    };
    child.on('error', (err) => {
      stderr += `\n${err.message}`;
      done(null);
    });
    child.on('close', (code) => done(code));
    if (opts.stdin !== undefined && child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(opts.stdin);
    }
  });
}

/** Parse JSON from script output, tolerating log lines printed before it. */
export function parseJsonOutput(stdout: string): unknown {
  const text = stdout.trim();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    // Some scripts print a notice line before the JSON document.
  }
  const starts = [text.indexOf('{'), text.indexOf('[')].filter((i) => i >= 0).sort((a, b) => a - b);
  for (const at of starts) {
    try {
      return JSON.parse(text.slice(at));
    } catch {
      /* try the next candidate */
    }
  }
  return undefined;
}

/** Split a chunk stream into whole lines. */
function lineSplitter(onLines: (lines: string[]) => void): { push: (chunk: string) => void; flush: () => void } {
  let rest = '';
  return {
    push(chunk) {
      const text = rest + chunk;
      const parts = text.split(/\r?\n/);
      rest = parts.pop() ?? '';
      // A progress bar redraws one line with carriage returns; keep the last frame.
      const lines = parts.map((line) => line.split('\r').pop() ?? '');
      if (lines.length) onLines(lines);
    },
    flush() {
      if (rest) onLines([rest.split('\r').pop() ?? '']);
      rest = '';
    },
  };
}

/**
 * Run a script as a background job, streaming its output into the job log.
 * Resolves when the process exits; the job record carries the outcome.
 */
export async function runScriptJob(
  jobId: string,
  script: string,
  args: string[],
  opts: RunOptions & { okExitCodes?: number[] } = {},
): Promise<RunResult> {
  const started = Date.now();
  let child: ChildProcess;
  try {
    child = await start(script, args, opts);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    markRunning(jobId);
    emit(jobId, 'error', { message });
    finishJob(jobId, 'failed', { summary: message });
    return { code: null, stdout: '', stderr: message, timedOut: false, durationMs: 0 };
  }
  markRunning(jobId);
  emit(jobId, 'status', { message: `node ${script} ${args.join(' ')}`.trim() });
  return await new Promise<RunResult>((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let cancelled = false;
    let settled = false;
    const out = lineSplitter((lines) => emit(jobId, 'stdout', { lines }));
    const err = lineSplitter((lines) => emit(jobId, 'stderr', { lines }));
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, opts.timeoutMs ?? 30 * 60_000);
    onCancel(jobId, () => {
      cancelled = true;
      killTree(child);
    });
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
      if (stdout.length < MAX_CAPTURE) stdout += chunk;
      out.push(chunk);
    });
    child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
      if (stderr.length < MAX_CAPTURE) stderr += chunk;
      err.push(chunk);
    });
    const done = (code: number | null, failure?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      out.flush();
      err.flush();
      const durationMs = Date.now() - started;
      const okCodes = opts.okExitCodes ?? [0];
      if (cancelled) finishJob(jobId, 'cancelled', { exitCode: code, summary: 'Stopped.' });
      else if (timedOut) finishJob(jobId, 'failed', { exitCode: code, summary: 'Stopped: it ran past the time limit.' });
      else if (failure) finishJob(jobId, 'failed', { exitCode: code, summary: failure });
      else if (code !== null && okCodes.includes(code)) finishJob(jobId, 'succeeded', { exitCode: code, summary: `Finished in ${(durationMs / 1000).toFixed(1)}s.` });
      else finishJob(jobId, 'failed', { exitCode: code, summary: `Exited with code ${code}.` });
      resolve({ code, stdout, stderr, timedOut, durationMs });
    };
    child.on('error', (e) => {
      emit(jobId, 'error', { message: e.message });
      done(null, e.message);
    });
    child.on('close', (code) => done(code));
    if (opts.stdin !== undefined && child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(opts.stdin);
    }
  });
}
