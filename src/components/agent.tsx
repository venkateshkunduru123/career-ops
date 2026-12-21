// AI workflow pieces: the launcher for a mode and the transcript of a run.
import { Bot, ChevronDown, ChevronRight, FileText, Globe, Pencil, Search, Sparkles, Terminal, User, Wrench } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { AgentScope, JobEvent, ModeInput } from '../../shared/types.ts';
import { errorMessage } from '../lib/api.ts';
import { formatDuration, formatMoney } from '../lib/format.ts';
import { useModes, useStartSession, type ModeInfo, type ScopeInfo } from '../lib/queries.ts';
import { Markdown } from './markdown.tsx';
import { Badge, Button, Callout, cx, Dialog, Field, Input, LoadingBlock, Select, Textarea, type ButtonProps } from './ui.tsx';

export const SCOPE_ORDER: AgentScope[] = ['read', 'research', 'write'];
const SCOPE_TONE = { read: 'ok', research: 'info', write: 'warn' } as const;

export function ScopeBadge({ scope, scopes }: { scope: AgentScope; scopes?: Record<AgentScope, ScopeInfo> }) {
  const label = scopes?.[scope]?.label ?? { read: 'Read only', research: 'Research', write: 'Full workflow' }[scope];
  return <Badge tone={SCOPE_TONE[scope]} title={scopes?.[scope]?.summary}>{label}</Badge>;
}

function InputField({ def, value, onChange }: { def: ModeInput; value: string; onChange: (v: string) => void }) {
  let control;
  if (def.kind === 'enum') {
    control = (
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {def.options?.map((o) => <option key={o} value={o}>{o || '—'}</option>)}
      </Select>
    );
  } else if (def.kind === 'text') {
    control = <Textarea rows={5} value={value} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />;
  } else {
    control = <Input type={def.kind === 'url' ? 'url' : 'text'} inputMode={def.kind === 'number' ? 'numeric' : undefined} value={value} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
  return <Field label={def.label} help={def.help} required={def.required}>{control}</Field>;
}

/**
 * The form that starts an AI mode. On success it opens the conversation,
 * unless `onStarted` is given.
 */
export function ModeLauncher({ modeId, preset, onStarted, submitLabel }: {
  modeId: string; preset?: Record<string, string>; onStarted?: (sessionId: string) => void; submitLabel?: string;
}) {
  const modes = useModes();
  const start = useStartSession();
  const navigate = useNavigate();
  const mode = modes.data?.modes.find((m) => m.id === modeId);
  const [inputs, setInputs] = useState<Record<string, string>>(() => ({ ...(preset ?? {}) }));
  const [text, setText] = useState(preset?.__text ?? '');
  const [scope, setScope] = useState<AgentScope | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (modes.isLoading) return <LoadingBlock />;
  if (!mode) return <Callout tone="danger">This workflow is not available in your career-ops checkout.</Callout>;
  const scopes = modes.data!.scopes;
  const chosen = scope ?? mode.scope;
  const reduced = SCOPE_ORDER.indexOf(chosen) < SCOPE_ORDER.indexOf(mode.scope);

  const submit = async () => {
    setError(null);
    try {
      const clean: Record<string, string> = {};
      for (const def of mode.inputs) if (inputs[def.name]?.trim()) clean[def.name] = inputs[def.name];
      const res = await start.mutateAsync({ modeId: mode.id, inputs: clean, text, scope: chosen });
      if (onStarted) onStarted(res.session.id);
      else navigate(`/assistant/${res.session.id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="text-[13.5px] text-ink-2">{mode.description}</p>
      {!mode.available && <Callout tone="warn">The prompt file for this workflow is missing from your career-ops checkout.</Callout>}
      {mode.inputs.map((def) => (
        <InputField key={def.name} def={def} value={inputs[def.name] ?? ''} onChange={(v) => setInputs((s) => ({ ...s, [def.name]: v }))} />
      ))}
      <Field label="Anything else the assistant should know (optional)">
        <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Extra instructions for this run" />
      </Field>
      <div>
        <div className="mb-1 text-[13px] font-medium text-ink-2">What this run may do</div>
        <div className="grid gap-2 sm:grid-cols-3">
          {SCOPE_ORDER.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setScope(s)}
              className={cx('rounded-lg border p-2.5 text-left transition-colors', chosen === s ? 'border-accent bg-accent-soft' : 'border-line-strong hover:bg-surface-2')}
            >
              <div className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                {scopes[s].label}
                {s === mode.scope && <span className="text-[11.5px] font-normal text-muted">(recommended)</span>}
              </div>
              <div className="mt-0.5 text-[12.5px] leading-snug text-muted">{scopes[s].summary}</div>
            </button>
          ))}
        </div>
        {reduced && (
          <p className="mt-1.5 text-[12.5px] text-warn">
            This workflow normally saves its results. With less access it will show them in the conversation instead of saving them.
          </p>
        )}
      </div>
      {error && <Callout tone="danger" title="Could not start">{error}</Callout>}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" icon={<Sparkles className="size-4" />} loading={start.isPending} disabled={!mode.available}>
          {submitLabel ?? 'Start'}
        </Button>
        <span className="text-[12.5px] text-muted">Runs on your Claude Code CLI. Nothing is ever submitted or sent for you.</span>
      </div>
    </form>
  );
}

/** A button that opens the launcher for one mode in a dialog. Use this to offer an AI action from any page. */
export function ModeButton({ modeId, preset, children, title, ...button }: {
  modeId: string; preset?: Record<string, string>; children: ReactNode; title?: string;
} & Omit<ButtonProps, 'onClick' | 'title'>) {
  const [open, setOpen] = useState(false);
  const modes = useModes();
  const mode = modes.data?.modes.find((m) => m.id === modeId);
  return (
    <>
      <Button icon={<Sparkles className="size-4" />} {...button} onClick={() => setOpen(true)}>{children}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} size="lg" title={title ?? mode?.title ?? 'Start workflow'}>
        {open && <ModeLauncher modeId={modeId} preset={preset} />}
      </Dialog>
    </>
  );
}

export function modeGroupLabel(group: ModeInfo['group']): string {
  return {
    evaluate: 'Find & evaluate', apply: 'Apply & follow up', documents: 'CV & documents', interview: 'Interviews',
    network: 'Outreach', research: 'Research', profile: 'Your profile', analysis: 'Analysis', system: 'System',
  }[group];
}

// ---- transcript --------------------------------------------------------------

const TOOL_ICON: Record<string, typeof Wrench> = {
  Read: FileText, Glob: Search, Grep: Search, Write: Pencil, Edit: Pencil, MultiEdit: Pencil, Bash: Terminal, WebFetch: Globe, WebSearch: Globe,
};

function toolSummary(name: string, rawInput: string): string {
  let input: any = {};
  try {
    input = JSON.parse(rawInput);
  } catch {
    return rawInput.slice(0, 120);
  }
  const short = (p: unknown) => String(p ?? '').replace(/\\/g, '/').split('/').slice(-3).join('/');
  switch (name) {
    case 'Read': return short(input.file_path);
    case 'Write': case 'Edit': case 'MultiEdit': return short(input.file_path);
    case 'Glob': return String(input.pattern ?? '');
    case 'Grep': return `"${input.pattern ?? ''}"${input.path ? ` in ${short(input.path)}` : ''}`;
    case 'Bash': return String(input.command ?? '');
    case 'WebFetch': return String(input.url ?? '');
    case 'WebSearch': return String(input.query ?? '');
    case 'TodoWrite': return 'Updated its task list';
    default: return rawInput.slice(0, 120);
  }
}

const TOOL_VERB: Record<string, string> = {
  Read: 'Read', Glob: 'Listed files', Grep: 'Searched', Write: 'Wrote', Edit: 'Edited', MultiEdit: 'Edited', Bash: 'Ran', WebFetch: 'Fetched', WebSearch: 'Searched the web', TodoWrite: 'Planned',
};

function ToolCall({ call, result }: { call: JobEvent; result?: JobEvent }) {
  const [open, setOpen] = useState(false);
  const name = String(call.data?.name ?? 'Tool');
  const Icon = TOOL_ICON[name] ?? Wrench;
  const failed = Boolean(result?.data?.isError);
  const blocked = failed && /Blocked by the Career Ops UI guard/.test(String(result?.data?.text ?? ''));
  return (
    <div className="text-[13px]">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-muted hover:bg-surface-2">
        {open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />}
        <Icon className="size-3.5 shrink-0" />
        <span className="shrink-0 font-medium text-ink-2">{TOOL_VERB[name] ?? name}</span>
        <span className="min-w-0 truncate font-mono text-[12px]">{toolSummary(name, String(call.data?.input ?? ''))}</span>
        {blocked ? <Badge tone="warn" className="ml-auto shrink-0">Blocked by guard</Badge> : failed ? <Badge tone="danger" className="ml-auto shrink-0">Failed</Badge> : !result ? <span className="ml-auto size-1.5 shrink-0 rounded-full bg-info animate-pulse-soft" /> : null}
      </button>
      {open && (
        <div className="ml-6 mt-1 space-y-1">
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-surface-2 p-2 font-mono text-[12px]">{String(call.data?.input ?? '')}</pre>
          {result && <pre className={cx('max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-surface-2 p-2 font-mono text-[12px]', failed && 'text-danger')}>{String(result.data?.text ?? '') || '(no output)'}</pre>}
        </div>
      )}
    </div>
  );
}

/** One turn of a conversation: what the person sent, what the agent did and said. */
export function TurnView({ events, partial, live }: { events: JobEvent[]; partial?: string; live?: boolean }) {
  const results = useMemo(() => {
    const map = new Map<string, JobEvent>();
    for (const e of events) if (e.type === 'tool_result' && e.data?.id) map.set(e.data.id, e);
    return map;
  }, [events]);
  // Consecutive tool calls are grouped into one quiet block between pieces of prose.
  const blocks: Array<{ kind: 'user' | 'text' | 'tools' | 'error' | 'result'; events: JobEvent[] }> = [];
  for (const e of events) {
    if (e.type === 'user') blocks.push({ kind: 'user', events: [e] });
    else if (e.type === 'text') blocks.push({ kind: 'text', events: [e] });
    else if (e.type === 'tool') {
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'tools') last.events.push(e);
      else blocks.push({ kind: 'tools', events: [e] });
    } else if (e.type === 'error') blocks.push({ kind: 'error', events: [e] });
    else if (e.type === 'result') blocks.push({ kind: 'result', events: [e] });
  }
  return (
    <div className="space-y-3">
      {blocks.map((block, i) => {
        const first = block.events[0];
        if (block.kind === 'user') {
          return (
            <div key={i} className="flex justify-end gap-2">
              <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-accent-soft px-3.5 py-2 text-[13.5px] text-ink">{first.data?.text}</div>
              <div className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-ink-2"><User className="size-4" /></div>
            </div>
          );
        }
        if (block.kind === 'text') {
          return (
            <div key={i} className="flex gap-2">
              <div className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink"><Bot className="size-4" /></div>
              <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-3 shadow-card"><Markdown>{String(first.data?.text ?? '')}</Markdown></div>
            </div>
          );
        }
        if (block.kind === 'tools') {
          return (
            <div key={i} className="ml-9 rounded-lg border border-line bg-surface px-1.5 py-1">
              {block.events.map((call) => <ToolCall key={call.seq} call={call} result={results.get(call.data?.id)} />)}
            </div>
          );
        }
        if (block.kind === 'error') return <Callout key={i} tone="danger" className="ml-9">{String(first.data?.message ?? 'Something went wrong.')}</Callout>;
        const r = first.data ?? {};
        return (
          <div key={i} className="ml-9">
            {r.isError && r.text && <Callout tone="danger" className="mb-1.5">{r.text}</Callout>}
            <div className="text-[12px] text-muted">
              {r.isError ? 'Ended with an error' : 'Finished'} · {formatDuration(r.durationMs ?? 0)}
              {r.costUsd ? ` · ${formatMoney(r.costUsd)} of model usage` : ''}
            </div>
          </div>
        );
      })}
      {partial && (
        <div className="flex gap-2">
          <div className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink"><Bot className="size-4" /></div>
          <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-3 shadow-card"><Markdown>{partial}</Markdown></div>
        </div>
      )}
      {live && !partial && (
        <div className="ml-9 flex items-center gap-2 text-[13px] text-muted">
          <span className="size-1.5 rounded-full bg-accent animate-pulse-soft" />
          Working…
        </div>
      )}
    </div>
  );
}
