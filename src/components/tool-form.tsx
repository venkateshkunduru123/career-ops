// A form generated from a tool definition, and a runner that shows the result.
import { Play } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ParamDef, ToolRunResult } from '../../shared/types.ts';
import { errorMessage } from '../lib/api.ts';
import { execTool, startTool, useTools, type ToolInfo, type ToolValues } from '../lib/queries.ts';
import { DataView } from './data-view.tsx';
import { JobPanel } from './job-log.tsx';
import { Badge, Button, Callout, Checkbox, ConfirmDialog, cx, Field, Input, Select, Textarea } from './ui.tsx';

export function initialValues(params: ParamDef[], preset: ToolValues = {}): ToolValues {
  const values: ToolValues = {};
  for (const p of params) values[p.name] = preset[p.name] ?? p.default ?? (p.kind === 'flag' ? false : '');
  return values;
}

export function ParamField({ def, value, onChange }: { def: ParamDef; value: ToolValues[string]; onChange: (v: ToolValues[string]) => void }) {
  if (def.kind === 'flag') {
    return (
      <div>
        <Checkbox checked={value === true} onChange={onChange} label={def.label} />
        {def.help && <div className="ml-6 text-[12.5px] text-muted">{def.help}</div>}
      </div>
    );
  }
  const text = value === undefined || value === null ? '' : String(value);
  let control;
  if (def.kind === 'enum') {
    control = (
      <Select value={text} onChange={(e) => onChange(e.target.value)}>
        {!def.required && !def.options?.includes('') && <option value="">—</option>}
        {def.options?.map((o) => (
          <option key={o} value={o}>{o || '—'}</option>
        ))}
      </Select>
    );
  } else if (def.kind === 'text' || def.kind === 'stdin' || def.kind === 'list') {
    control = <Textarea rows={def.kind === 'list' ? 3 : 6} value={text} placeholder={def.placeholder ?? (def.kind === 'list' ? 'One per line' : undefined)} onChange={(e) => onChange(e.target.value)} className="font-mono text-[13px]" />;
  } else {
    control = <Input type={def.kind === 'number' ? 'number' : 'text'} value={text} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
  return <Field label={def.label} help={def.help} required={def.required}>{control}</Field>;
}

export function ToolBadges({ tool }: { tool: ToolInfo }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {tool.writes ? <Badge tone="warn" title={tool.writesWhat}>Changes files</Badge> : <Badge tone="ok">Read-only</Badge>}
      {tool.needs?.includes('network') && <Badge tone="info">Network</Badge>}
      {tool.needs?.includes('browser') && <Badge tone="info">Browser</Badge>}
      {tool.needs?.includes('api-key') && <Badge tone="violet">API key</Badge>}
      {tool.needs?.includes('gh') && <Badge>GitHub CLI</Badge>}
      {tool.needs?.includes('latex') && <Badge>LaTeX</Badge>}
    </span>
  );
}

export function ToolResult({ result, output }: { result: ToolRunResult; output: 'json' | 'text' }) {
  const text = result.stdout.trim();
  const err = result.stderr.trim();
  return (
    <div className="space-y-2">
      {result.timedOut && <Callout tone="danger">It ran past the time limit and was stopped.</Callout>}
      {!result.ok && !result.timedOut && <Callout tone="warn">The script exited with code {String(result.exitCode)}.</Callout>}
      {output === 'json' && result.json !== undefined ? (
        <div className="rounded-lg border border-line bg-surface p-3"><DataView data={result.json} /></div>
      ) : text ? (
        <pre className="max-h-[520px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-surface-2 p-3 font-mono text-[12.5px] leading-relaxed">{text}</pre>
      ) : (
        !err && <div className="text-[13px] text-muted">The script finished without printing anything.</div>
      )}
      {err && (
        <details className="text-[13px]" open={!text}>
          <summary className="text-muted">Messages ({err.split('\n').length} lines)</summary>
          <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-surface-2 p-3 font-mono text-[12.5px] text-warn">{err}</pre>
        </details>
      )}
    </div>
  );
}

/**
 * Form + run button + result for one tool. Quick tools run inline; long ones
 * run as a background job with a live log.
 */
export function ToolRunner({ tool, preset, onDone, compact, runLabel }: {
  tool: ToolInfo; preset?: ToolValues; onDone?: () => void; compact?: boolean; runLabel?: string;
}) {
  const [values, setValues] = useState<ToolValues>(() => initialValues(tool.params, preset));
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ToolRunResult | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const flags = useMemo(() => tool.params.filter((p) => p.kind === 'flag'), [tool.params]);
  const fields = useMemo(() => tool.params.filter((p) => p.kind !== 'flag'), [tool.params]);

  const run = async () => {
    setConfirm(false);
    setRunning(true);
    setError(null);
    setResult(null);
    setJobId(null);
    try {
      if (tool.long) {
        const job = await startTool(tool.id, values);
        setJobId(job.id);
      } else {
        setResult(await execTool(tool.id, values));
        onDone?.();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  // A dry run or preview flag turns a writing tool into a safe one for this run.
  const dry = tool.params.some((p) => p.kind === 'flag' && /dry|preview/i.test(p.flag ?? '') && values[p.name] === true);

  return (
    <div className={cx('space-y-4', compact && 'space-y-3')}>
      {!tool.available && <Callout tone="warn">This script is not in your career-ops checkout. Update career-ops to use it.</Callout>}
      {fields.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((def) => (
            <div key={def.name} className={cx((def.kind === 'text' || def.kind === 'stdin' || def.kind === 'list') && 'sm:col-span-2')}>
              <ParamField def={def} value={values[def.name]} onChange={(v) => setValues((s) => ({ ...s, [def.name]: v }))} />
            </div>
          ))}
        </div>
      )}
      {flags.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {flags.map((def) => (
            <ParamField key={def.name} def={def} value={values[def.name]} onChange={(v) => setValues((s) => ({ ...s, [def.name]: v }))} />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" icon={<Play className="size-4" />} loading={running} disabled={!tool.available} onClick={() => (tool.writes && !dry ? setConfirm(true) : void run())}>
          {runLabel ?? 'Run'}
        </Button>
        {!compact && <ToolBadges tool={tool} />}
      </div>
      {error && <Callout tone="danger" title="Could not run">{error}</Callout>}
      {result && <ToolResult result={result} output={tool.output} />}
      {jobId && <JobPanel jobId={jobId} onDone={() => onDone?.()} />}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void run()} title={`Run "${tool.title}"?`} confirmLabel="Run">
        This changes files: {tool.writesWhat ?? 'see the description above'}.
      </ConfirmDialog>
    </div>
  );
}

/**
 * A tool by id, ready to drop into any page: title, description and runner.
 * Collapsed by default so a page can offer several without becoming a wall of forms.
 */
export function ToolPanel({ id, preset, title, description, defaultOpen = false, runLabel, onDone }: {
  id: string; preset?: ToolValues; title?: string; description?: string; defaultOpen?: boolean; runLabel?: string; onDone?: () => void;
}) {
  const tools = useTools();
  const [open, setOpen] = useState(defaultOpen);
  const tool = tools.data?.find((t) => t.id === id);
  if (tools.isLoading) return null;
  if (!tool) return <Callout tone="warn">The tool "{id}" is not in the catalogue.</Callout>;
  return (
    <section className="rounded-xl border border-line bg-surface shadow-card">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-semibold">{title ?? tool.title}</span>
            <ToolBadges tool={tool} />
          </div>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">{description ?? tool.description}</p>
        </div>
        <span className="mt-0.5 shrink-0 text-[13px] font-medium text-accent">{open ? 'Hide' : 'Open'}</span>
      </button>
      {open && <div className="border-t border-line px-4 py-4"><ToolRunner tool={tool} preset={preset} compact runLabel={runLabel} onDone={onDone} /></div>}
    </section>
  );
}
