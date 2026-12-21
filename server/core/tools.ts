// Turning form values into an argument array, and running a tool.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ensureStateDir } from '../config.ts';
import { HttpError } from './paths.ts';
import { parseJsonOutput, runScript, runScriptJob } from './run-script.ts';
import { createJob } from './jobs.ts';
import { getTool } from './registry/tools.ts';
import type { JobRecord, ParamDef, ToolDef, ToolRunResult } from '../../shared/types.ts';

export type ToolValues = Record<string, string | number | boolean | null | undefined>;

type Built = { argv: string[]; stdin?: string; tempFiles: string[] };

function text(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function checkValue(def: ParamDef, value: string): void {
  if (value.includes('\0')) throw new HttpError(400, 'bad_value', `${def.label}: invalid character.`);
  if (def.kind === 'number' && value !== '' && !/^-?\d+(\.\d+)?$/.test(value.trim())) {
    throw new HttpError(400, 'bad_value', `${def.label} must be a number.`);
  }
  if (def.kind === 'enum' && value !== '' && def.options && !def.options.includes(value)) {
    throw new HttpError(400, 'bad_value', `${def.label}: "${value}" is not one of the allowed values.`);
  }
}

/** A bare argument that starts with a dash would be read by the script as an option. */
function notAnOption(def: ParamDef, value: string): string {
  if (/^-/.test(value) && !/^-?\d+(\.\d+)?$/.test(value)) {
    throw new HttpError(400, 'bad_value', `${def.label} cannot start with "-".`);
  }
  return value;
}

export function buildArgs(tool: ToolDef, values: ToolValues): Built {
  const argv: string[] = [...(tool.baseArgs ?? [])];
  const tempFiles: string[] = [];
  let stdin: string | undefined;
  for (const def of tool.params) {
    const raw = values[def.name];
    if (def.kind === 'flag') {
      if (raw === true || raw === 'true' || raw === 1 || raw === '1') argv.push(def.flag!);
      continue;
    }
    const value = text(raw).replace(/\r\n/g, '\n');
    const trimmed = def.kind === 'text' || def.kind === 'stdin' ? value : value.trim();
    if (!trimmed.trim()) {
      if (def.required) throw new HttpError(400, 'missing_value', `${def.label} is required.`);
      continue;
    }
    checkValue(def, trimmed);
    switch (def.kind) {
      case 'string':
      case 'number':
      case 'enum':
        if (!def.flag) argv.push(notAnOption(def, trimmed));
        else if (def.join === 'equals') argv.push(`${def.flag}=${trimmed}`);
        else argv.push(def.flag, trimmed);
        break;
      case 'positional':
        argv.push(notAnOption(def, trimmed));
        break;
      case 'list':
        for (const line of trimmed.split('\n').map((l) => l.trim()).filter(Boolean)) argv.push(notAnOption(def, line));
        break;
      case 'text': {
        const dir = path.join(ensureStateDir('tmp'));
        mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${randomUUID()}.txt`);
        writeFileSync(file, trimmed, 'utf8');
        tempFiles.push(file);
        if (!def.flag) argv.push(file);
        else if (def.join === 'equals') argv.push(`${def.flag}=${file}`);
        else argv.push(def.flag, file);
        break;
      }
      case 'stdin':
        stdin = trimmed;
        break;
      default:
        break;
    }
  }
  argv.push(...(tool.tailArgs ?? []));
  return { argv, stdin, tempFiles };
}

function cleanup(files: string[]): void {
  for (const file of files) rmSync(file, { force: true });
}

function requireTool(id: string): ToolDef {
  const tool = getTool(id);
  if (!tool) throw new HttpError(404, 'no_tool', `Unknown tool: ${id}`);
  return tool;
}

/** Run a tool and wait for it. For quick scripts whose result a page renders. */
export async function execTool(id: string, values: ToolValues = {}, opts: { timeoutMs?: number } = {}): Promise<ToolRunResult> {
  const tool = requireTool(id);
  const built = buildArgs(tool, values);
  try {
    const res = await runScript(tool.script, built.argv, { stdin: built.stdin, timeoutMs: opts.timeoutMs ?? 120_000 });
    const okCodes = tool.okExitCodes ?? [0];
    const result: ToolRunResult = {
      toolId: tool.id,
      argv: built.argv,
      exitCode: res.code,
      ok: !res.timedOut && res.code !== null && okCodes.includes(res.code),
      timedOut: res.timedOut,
      durationMs: res.durationMs,
      stdout: res.stdout,
      stderr: res.stderr,
    };
    if (tool.output === 'json') result.json = parseJsonOutput(res.stdout);
    return result;
  } finally {
    cleanup(built.tempFiles);
  }
}

/** Start a tool as a background job with a live log. */
export function startToolJob(id: string, values: ToolValues = {}, title?: string, opts: { env?: Record<string, string> } = {}): JobRecord {
  const tool = requireTool(id);
  const built = buildArgs(tool, values);
  const job = createJob('tool', title || tool.title, { toolId: tool.id, script: tool.script, argv: built.argv, output: tool.output });
  void runScriptJob(job.id, tool.script, built.argv, { stdin: built.stdin, okExitCodes: tool.okExitCodes, env: opts.env }).finally(() => cleanup(built.tempFiles));
  return job;
}
