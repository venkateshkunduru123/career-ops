// Assistant: run any AI workflow, or just ask. Conversations are kept so a
// run can be continued later.
import { ArrowUp, MessageSquarePlus, Pencil, Search, Square, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AgentScope, AgentSession, JobEvent, JobRecord } from '../../shared/types.ts';
import { ModeLauncher, ScopeBadge, SCOPE_ORDER, TurnView, modeGroupLabel } from '../components/agent.tsx';
import { JobStatusBadge } from '../components/status.tsx';
import { useToast } from '../components/toast.tsx';
import {
  Button, Callout, Card, ConfirmDialog, cx, Dialog, EmptyState, ErrorBlock, IconButton, Input, LoadingBlock, PageHeader, Segmented, Textarea,
} from '../components/ui.tsx';
import { api, errorMessage } from '../lib/api.ts';
import { formatMoney, timeAgo } from '../lib/format.ts';
import { invalidateData, keys, useModes, useSession, useSessions, useStartSession, useSystemStatus, type ModeInfo } from '../lib/queries.ts';
import { useJobStream } from '../lib/use-job-stream.ts';

function SessionList() {
  const sessions = useSessions();
  return (
    <aside className="no-print flex h-full w-[264px] shrink-0 flex-col border-r border-line bg-surface">
      <div className="p-3">
        <Link to="/assistant" className="flex h-9 items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-accent-ink hover:bg-accent-hover">
          <MessageSquarePlus className="size-4" /> New
        </Link>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {sessions.data?.length === 0 && <div className="px-2 py-6 text-center text-[13px] text-muted">No conversations yet.</div>}
        {sessions.data?.map((s) => (
          <NavLink
            key={s.id}
            to={`/assistant/${s.id}`}
            className={({ isActive }) => cx('mb-0.5 block rounded-lg px-2.5 py-2', isActive ? 'bg-accent-soft' : 'hover:bg-surface-2')}
          >
            <div className="flex items-center gap-1.5">
              {(s.status === 'running' || s.status === 'queued') && <span className="size-1.5 shrink-0 rounded-full bg-info animate-pulse-soft" />}
              {s.status === 'failed' && <span className="size-1.5 shrink-0 rounded-full bg-danger" />}
              <span className="truncate text-[13.5px] font-medium">{s.title || 'Untitled'}</span>
            </div>
            <div className="mt-0.5 text-[12px] text-muted">{timeAgo(s.updatedAt)}</div>
          </NavLink>
        ))}
      </div>
    </aside>
  );
}

function AgentUnavailable() {
  const status = useSystemStatus();
  if (!status.data || status.data.agent.resolved) return null;
  return (
    <Callout tone="warn" className="mb-4" title="The Claude Code CLI was not found" actions={<Link className="font-medium text-accent hover:underline" to="/settings/system">Open Settings</Link>}>
      AI workflows run on the <code className="font-mono">{status.data.agent.bin}</code> command. Install Claude Code, or set the path to it in Settings.
    </Callout>
  );
}

function Home() {
  const modes = useModes();
  const start = useStartSession();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [scope, setScope] = useState<AgentScope>('research');
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const groups = useMemo(() => {
    const list = (modes.data?.modes ?? []).filter((m) => {
      const q = filter.trim().toLowerCase();
      return !q || `${m.title} ${m.id} ${m.description}`.toLowerCase().includes(q);
    });
    const map = new Map<string, ModeInfo[]>();
    for (const m of list) {
      const key = modeGroupLabel(m.group);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(m);
    }
    return [...map.entries()];
  }, [modes.data, filter]);

  const ask = async () => {
    if (!text.trim()) return;
    setError(null);
    try {
      const res = await start.mutateAsync({ text, scope });
      navigate(`/assistant/${res.session.id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-6">
      <PageHeader title="Assistant" description="Every career-ops AI workflow, started from a form. Or describe what you need in your own words." />
      <AgentUnavailable />
      <Card className="mb-6">
        <Textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void ask();
          }}
          placeholder="Ask anything about your job search. For example: “Which of my evaluated roles should I apply to first, and why?”"
          className="border-0 px-1 shadow-none focus:ring-0"
        />
        <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-line pt-3">
          <Segmented
            size="sm"
            value={scope}
            onChange={setScope}
            options={SCOPE_ORDER.map((s) => ({ value: s, label: modes.data?.scopes[s]?.label ?? s, title: modes.data?.scopes[s]?.summary }))}
          />
          <span className="min-w-0 flex-1 text-[12.5px] text-muted">{modes.data?.scopes[scope]?.summary}</span>
          <Button variant="primary" icon={<ArrowUp className="size-4" />} loading={start.isPending} disabled={!text.trim()} onClick={() => void ask()}>Ask</Button>
        </div>
        {error && <Callout tone="danger" className="mt-3">{error}</Callout>}
      </Card>

      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">Workflows</h2>
        <div className="relative w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter workflows" className="pl-8" />
        </div>
      </div>
      {modes.isLoading && <LoadingBlock />}
      {modes.error && <ErrorBlock error={modes.error} onRetry={() => void modes.refetch()} />}
      {groups.map(([label, list]) => (
        <section key={label} className="mb-5">
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted">{label}</h3>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((m) => (
              <Link
                key={m.id}
                to={`/assistant/new/${m.id}`}
                className={cx('group rounded-xl border border-line bg-surface p-3.5 shadow-card transition-colors hover:border-accent', !m.available && 'opacity-50')}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[14px] font-semibold group-hover:text-accent">{m.title}</div>
                  <ScopeBadge scope={m.scope} scopes={modes.data?.scopes} />
                </div>
                <p className="mt-1 text-[13px] leading-snug text-muted">{m.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {!modes.isLoading && groups.length === 0 && <EmptyState title="No workflow matches">Try a different word, or ask in your own words above.</EmptyState>}
    </div>
  );
}

function NewFromMode() {
  const { modeId = '' } = useParams();
  const modes = useModes();
  const mode = modes.data?.modes.find((m) => m.id === modeId);
  // Values can be pre-filled through the address, e.g. ?report=012&company=Acme.
  const preset = useMemo(() => Object.fromEntries(new URLSearchParams(window.location.search).entries()), []);
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-6">
      <PageHeader title={mode?.title ?? 'Start a workflow'} back={{ to: '/assistant', label: 'All workflows' }} />
      <AgentUnavailable />
      <Card><ModeLauncher key={modeId} modeId={modeId} preset={preset} /></Card>
    </div>
  );
}

function LiveTurn({ job, events, onEnded }: { job: JobRecord; events: JobEvent[]; onEnded: () => void }) {
  const stream = useJobStream(job.id, { job, events });
  const ended = useRef(false);
  useEffect(() => {
    if (!stream.live && stream.job?.endedAt && !ended.current) {
      ended.current = true;
      onEnded();
    }
  }, [stream.live, stream.job, onEnded]);
  return (
    <>
      <TurnView events={stream.events} partial={stream.partial} live={stream.live} />
      {stream.error && <Callout tone="warn" className="ml-9 mt-2">{stream.error}</Callout>}
    </>
  );
}

function Conversation() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const detail = useSession(id);
  const modes = useModes();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [title, setTitle] = useState('');
  const bottom = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const session: AgentSession | undefined = detail.data?.session;
  const turns = detail.data?.turns ?? [];
  const lastTurn = turns[turns.length - 1];
  const busy = Boolean(lastTurn && !lastTurn.job.endedAt);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.session(id) });
    void qc.invalidateQueries({ queryKey: keys.sessions });
    void qc.invalidateQueries({ queryKey: keys.jobs });
    invalidateData(qc);
  };

  // Keep the newest content in view while the agent is working.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new MutationObserver(() => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el, { childList: true, subtree: true, characterData: true });
    el.scrollTop = el.scrollHeight;
    return () => observer.disconnect();
  }, [id, detail.isSuccess]);

  if (detail.isLoading) return <LoadingBlock />;
  if (detail.error || !session) {
    return <div className="p-6"><Callout tone="danger" title="Conversation not found">It may have been deleted. <Link className="text-accent hover:underline" to="/assistant">Start a new one</Link>.</Callout></div>;
  }

  const send = async () => {
    if (!text.trim() || busy) return;
    setSending(true);
    try {
      await api.post(`/agent/sessions/${id}/messages`, { text });
      setText('');
      refresh();
    } catch (err) {
      toast.error(err);
    } finally {
      setSending(false);
    }
  };

  const mode = modes.data?.modes.find((m) => m.id === session.modeId);

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-5 py-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold">{session.title || 'Untitled'}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            {mode && <span>{mode.title}</span>}
            <ScopeBadge scope={session.scope} scopes={modes.data?.scopes} />
            <JobStatusBadge status={busy ? 'running' : session.status} />
            {session.costUsd > 0 && <span>{formatMoney(session.costUsd)} of model usage</span>}
          </div>
        </div>
        <IconButton label="Rename" onClick={() => { setTitle(session.title); setRenameOpen(true); }}><Pencil className="size-4" /></IconButton>
        <IconButton label="Delete conversation" onClick={() => setDeleteOpen(true)}><Trash2 className="size-4" /></IconButton>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-6 px-5 py-5">
          {turns.map((turn, i) =>
            i === turns.length - 1 && !turn.job.endedAt ? (
              <LiveTurn key={turn.job.id} job={turn.job} events={turn.events} onEnded={refresh} />
            ) : (
              <div key={turn.job.id}>
                <TurnView events={turn.events} />
                {turn.job.status === 'cancelled' && <div className="ml-9 mt-2 text-[12.5px] text-muted">You stopped this run.</div>}
                {turn.job.status === 'interrupted' && <Callout tone="warn" className="ml-9 mt-2">This run was cut off when the app restarted. Send a message to continue.</Callout>}
                {turn.job.status === 'failed' && !turn.events.some((e) => e.type === 'error' || (e.type === 'result' && e.data?.isError)) && (
                  <Callout tone="danger" className="ml-9 mt-2">{turn.job.summary ?? 'The run failed.'}</Callout>
                )}
              </div>
            ),
          )}
          <div ref={bottom} />
        </div>
      </div>

      <div className="no-print border-t border-line bg-surface px-5 py-3">
        <div className="mx-auto flex w-full max-w-3xl items-end gap-2">
          <Textarea
            rows={2}
            value={text}
            disabled={!session.cliSessionId && !busy}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={busy ? 'The assistant is working. You can reply when it finishes.' : session.cliSessionId ? 'Reply…  (Enter to send, Shift+Enter for a new line)' : 'This conversation did not start, so it cannot be continued.'}
            className="max-h-48 min-h-[44px] resize-y"
          />
          {busy ? (
            <Button variant="secondary" icon={<Square className="size-3.5" />} onClick={() => void api.post(`/agent/sessions/${id}/stop`).then(refresh)}>Stop</Button>
          ) : (
            <Button variant="primary" icon={<ArrowUp className="size-4" />} loading={sending} disabled={!text.trim() || !session.cliSessionId} onClick={() => void send()}>Send</Button>
          )}
        </div>
      </div>

      <Dialog
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Rename conversation"
        size="sm"
        footer={
          <>
            <Button onClick={() => setRenameOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void api.patch(`/agent/sessions/${id}`, { title }).then(() => { setRenameOpen(false); refresh(); })}>Save</Button>
          </>
        }
      >
        <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </Dialog>
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        danger
        confirmLabel="Delete"
        title="Delete this conversation?"
        onConfirm={() =>
          void api.del(`/agent/sessions/${id}`).then(() => {
            setDeleteOpen(false);
            void qc.invalidateQueries({ queryKey: keys.sessions });
            navigate('/assistant');
          }).catch((err) => toast.error(err))
        }
      >
        Only the transcript kept by this app is removed. Files the run saved (reports, drafts) stay.
      </ConfirmDialog>
    </div>
  );
}

export default function AssistantPage() {
  return (
    <div className="flex h-full">
      <SessionList />
      <div className="min-w-0 flex-1 overflow-y-auto">
        <Routes>
          <Route index element={<Home />} />
          <Route path="new/:modeId" element={<NewFromMode />} />
          <Route path=":id" element={<Conversation />} />
        </Routes>
      </div>
    </div>
  );
}

