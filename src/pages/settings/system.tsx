// This app's own settings, plus health checks and updates for career-ops.
import { CheckCircle2, FlaskConical, RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { JobEvent, JobRecord } from '../../../shared/types.ts';
import { JobPanel } from '../../components/job-log.tsx';
import { ToolRunner } from '../../components/tool-form.tsx';
import { useToast } from '../../components/toast.tsx';
import { Badge, Button, Callout, Card, CardHeader, ConfirmDialog, ErrorBlock, Field, Input, LoadingBlock, Mono, PageHeader, Row } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import { invalidateData, keys, startTool, useDoctor, useSystemStatus, useTools, useToolResult } from '../../lib/queries.ts';
import { useJobStream } from '../../lib/use-job-stream.ts';

type Settings = { codeRoot: string; dataRootOverride: string | null; agent: { bin: string; model: string | null; maxParallel: number; timeoutMinutes: number } };

function Folders() {
  const qc = useQueryClient();
  const toast = useToast();
  const status = useSystemStatus();
  const settings = useQuery({ queryKey: keys.settings, queryFn: () => api.get<{ settings: Settings; locks: { codeRoot: boolean; dataRoot: boolean } }>('/settings') });
  const [codeRoot, setCodeRoot] = useState('');
  const [dataRoot, setDataRoot] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (settings.data) {
      setCodeRoot(settings.data.settings.codeRoot);
      setDataRoot(settings.data.settings.dataRootOverride ?? '');
    }
  }, [settings.data]);
  if (settings.isLoading || !settings.data) return <LoadingBlock />;
  const locks = settings.data.locks;
  const changed = codeRoot !== settings.data.settings.codeRoot || dataRoot !== (settings.data.settings.dataRootOverride ?? '');
  const save = async () => {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {};
      if (!locks.codeRoot) body.codeRoot = codeRoot;
      if (!locks.dataRoot) body.dataRootOverride = dataRoot.trim() || null;
      await api.put('/settings', body);
      toast.ok('Saved');
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card className="mb-4">
      <CardHeader title="Folders" description="Where career-ops lives on this computer. This app reads the checkout and runs its scripts; it never changes career-ops code." />
      {status.data?.codeRootProblem && <Callout tone="danger" className="mb-3">{status.data.codeRootProblem}</Callout>}
      <div className="space-y-3">
        <Field label="career-ops folder" help={locks.codeRoot ? 'Set by the CAREER_OPS_CODE_ROOT environment variable for this run.' : 'The folder that contains doctor.mjs and modes/.'}>
          <Input value={codeRoot} disabled={locks.codeRoot} onChange={(e) => setCodeRoot(e.target.value)} className="font-mono text-[13px]" />
        </Field>
        <Field
          label="Your data folder"
          help={locks.dataRoot ? 'Set by the CAREER_OPS_ROOT environment variable for this run.' : 'Leave empty to use the career-ops folder itself (the default), or whatever its .career-ops-data marker says.'}
        >
          <Input value={dataRoot} disabled={locks.dataRoot} placeholder={status.data?.dataRoot} onChange={(e) => setDataRoot(e.target.value)} className="font-mono text-[13px]" />
        </Field>
        <div className="flex items-center gap-3">
          <Button variant="primary" loading={saving} disabled={!changed} onClick={() => void save()}>Save folders</Button>
          {status.data && <span className="text-[12.5px] text-muted">In use now: <Mono>{status.data.dataRoot}</Mono>{status.data.sandbox ? ' (sandbox sample data)' : ''}</span>}
        </div>
      </div>
    </Card>
  );
}

function AgentTest({ job, events }: { job: JobRecord; events: JobEvent[] }) {
  const stream = useJobStream(job.id, { job, events });
  const reply = stream.events.filter((e) => e.type === 'text').map((e) => e.data?.text).join(' ');
  const failed = stream.events.find((e) => e.type === 'error' || (e.type === 'result' && e.data?.isError));
  if (stream.live) return <Callout tone="info">Asking the assistant to reply…</Callout>;
  if (failed || stream.job?.status !== 'succeeded') {
    return (
      <Callout tone="danger" title="The assistant did not answer">
        {String(failed?.data?.text || failed?.data?.message || stream.job?.summary || 'The run failed.')}
        <div className="mt-1">If the message mentions the model, set a model below (for example <Mono>sonnet</Mono> or <Mono>opus</Mono>), or update the Claude Code CLI.</div>
      </Callout>
    );
  }
  return <Callout tone="ok" title="The assistant is working">It replied: “{reply.slice(0, 120)}”</Callout>;
}

function Agent() {
  const qc = useQueryClient();
  const toast = useToast();
  const status = useSystemStatus();
  const settings = useQuery({ queryKey: keys.settings, queryFn: () => api.get<{ settings: Settings }>('/settings') });
  const [form, setForm] = useState<Settings['agent'] | null>(null);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<{ job: JobRecord; events: JobEvent[] } | null>(null);
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    if (settings.data) setForm(settings.data.settings.agent);
  }, [settings.data]);
  if (!form || !settings.data) return <LoadingBlock />;
  const saved = settings.data.settings.agent;
  const changed = JSON.stringify(form) !== JSON.stringify(saved);
  const save = async () => {
    setSaving(true);
    try {
      await api.put('/settings', { agent: form });
      toast.ok('Saved');
      await qc.invalidateQueries({ queryKey: keys.settings });
      await qc.invalidateQueries({ queryKey: keys.status });
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };
  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const res = await api.post<{ job: JobRecord }>('/agent/sessions', { text: 'Connection test from the Career Ops UI. Reply with the single word: ready. Do not use any tools.', scope: 'read', title: 'Connection test' });
      setTest({ job: res.job, events: [] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setTesting(false);
    }
  };
  return (
    <Card className="mb-4">
      <CardHeader
        title="AI assistant"
        description="AI workflows run on the Claude Code command-line tool, using your existing login. No API key is stored by this app."
        actions={status.data?.agent.resolved ? <Badge tone="ok"><CheckCircle2 className="size-3.5" />Found</Badge> : <Badge tone="danger"><TriangleAlert className="size-3.5" />Not found</Badge>}
      />
      {status.data && (
        <div className="mb-3">
          <Row label="Command in use">{status.data.agent.resolved ? <Mono>{status.data.agent.resolved}</Mono> : <span className="text-danger">Not found on this computer</span>}</Row>
          <Row label="Version">{status.data.agent.version ?? '—'}</Row>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Command" help="A command name on your PATH, or the full path to the executable.">
          <Input value={form.bin} onChange={(e) => setForm({ ...form, bin: e.target.value })} className="font-mono text-[13px]" />
        </Field>
        <Field label="Model" help="Leave empty to use the CLI's default. Examples: sonnet, opus, or a full model id.">
          <Input value={form.model ?? ''} placeholder="CLI default" onChange={(e) => setForm({ ...form, model: e.target.value || null })} className="font-mono text-[13px]" />
        </Field>
        <Field label="Runs at the same time" help="More runs finish sooner but use your plan's limits faster.">
          <Input type="number" min={1} max={8} value={form.maxParallel} onChange={(e) => setForm({ ...form, maxParallel: Number(e.target.value) })} />
        </Field>
        <Field label="Time limit per reply (minutes)" help="A run that takes longer is stopped.">
          <Input type="number" min={1} max={240} value={form.timeoutMinutes} onChange={(e) => setForm({ ...form, timeoutMinutes: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" loading={saving} disabled={!changed} onClick={() => void save()}>Save</Button>
        <Button icon={<FlaskConical className="size-4" />} loading={testing} disabled={changed} title={changed ? 'Save first' : undefined} onClick={() => void runTest()}>Test the connection</Button>
        <span className="text-[12.5px] text-muted">The test sends one short message (a fraction of a cent of usage).</span>
      </div>
      {test && <div className="mt-3"><AgentTest key={test.job.id} job={test.job} events={test.events} /></div>}
    </Card>
  );
}

function SetupCheck() {
  const doctor = useDoctor();
  const qc = useQueryClient();
  return (
    <Card className="mb-4">
      <CardHeader
        title="Setup check"
        description="career-ops' own check of your CV, profile, targeting and scanner files."
        actions={<Button size="sm" icon={<RefreshCw className="size-4" />} loading={doctor.isFetching} onClick={() => void qc.invalidateQueries({ queryKey: keys.doctor })}>Check again</Button>}
      />
      {doctor.isLoading && <LoadingBlock />}
      {doctor.error && <ErrorBlock error={doctor.error} onRetry={() => void doctor.refetch()} />}
      {doctor.data && (
        <div className="space-y-2">
          {doctor.data.missing.length === 0 && doctor.data.unpersonalized.length === 0 && <Callout tone="ok">Your CV, profile, targeting and scanner files are in place.</Callout>}
          {doctor.data.missing.length > 0 && <Callout tone="danger" title="Missing files">{doctor.data.missing.join(', ')}</Callout>}
          {doctor.data.unpersonalized.map((u) => (
            <Callout key={u.path} tone="warn" title={`${u.path} is not personalized`}>{u.reason}. Effect: {u.impact}.</Callout>
          ))}
          {doctor.data.warnings
            // The check repeats each "not personalized" finding as a warning; show it once.
            .filter((w) => !doctor.data!.unpersonalized.some((u) => w.startsWith(u.path)))
            .map((w, i) => (
              <Callout key={i} tone="info"><span className="whitespace-pre-wrap">{w}</span></Callout>
            ))}
        </div>
      )}
    </Card>
  );
}

function Updates() {
  const qc = useQueryClient();
  const check = useToolResult<{ status: string; local?: string; remote?: string; changelog?: string }>('update-check', {}, { staleTime: 10 * 60_000 });
  const [confirm, setConfirm] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const toast = useToast();
  const info = check.data?.data;
  const available = info?.status === 'update-available';
  const apply = async () => {
    setConfirm(false);
    setStarting(true);
    try {
      const job = await startTool('update-apply');
      setJobId(job.id);
    } catch (err) {
      toast.error(err);
    } finally {
      setStarting(false);
    }
  };
  return (
    <Card className="mb-4">
      <CardHeader
        title="career-ops updates"
        description="Updates replace career-ops system files only. Your CV, profile, tracker and reports are never touched."
        actions={<Button size="sm" icon={<RefreshCw className="size-4" />} loading={check.isFetching} onClick={() => void qc.invalidateQueries({ queryKey: ['tool', 'update-check'] })}>Check now</Button>}
      />
      {check.isLoading && <LoadingBlock label="Checking…" />}
      {check.error && <ErrorBlock error={check.error} />}
      {info && !available && (
        <Callout tone={info.status === 'up-to-date' ? 'ok' : 'info'}>
          {info.status === 'up-to-date' && <>You are on the latest release{info.local ? ` (v${info.local})` : ''}.</>}
          {info.status === 'dismissed' && <>You chose to skip the available version. A newer release will be offered.</>}
          {info.status === 'offline' && <>Could not reach GitHub to check. Try again when you are online.</>}
          {info.status === 'managed-by-plugin' && <>career-ops is installed as a Claude Code plugin; update it from Claude's plugin manager.</>}
          {!['up-to-date', 'dismissed', 'offline', 'managed-by-plugin'].includes(info.status) && <>Status: {info.status}.</>}
        </Callout>
      )}
      {available && (
        <Callout tone="info" title={`Version ${info?.remote} is available (you have ${info?.local})`} actions={<Button size="sm" variant="primary" loading={starting} onClick={() => setConfirm(true)}>Install update</Button>}>
          {info?.changelog && <span className="whitespace-pre-wrap">{String(info.changelog).slice(0, 600)}</span>}
        </Callout>
      )}
      {jobId && <div className="mt-3"><JobPanel jobId={jobId} onDone={() => invalidateData(qc)} /></div>}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void apply()} title="Install the career-ops update?" confirmLabel="Install">
        This changes files inside your career-ops folder: scripts, modes and templates are replaced by version {info?.remote}. Your own files are kept. You can undo it afterwards with the "Undo the last career-ops update" tool.
      </ConfirmDialog>
    </Card>
  );
}

function HealthCheck() {
  const tools = useTools();
  const tool = tools.data?.find((t) => t.id === 'verify-pipeline');
  if (!tool) return null;
  return (
    <Card className="mb-4">
      <CardHeader title="Tracker health check" description={tool.description} />
      <ToolRunner tool={tool} compact runLabel="Run check" />
    </Card>
  );
}

export default function SystemSettings() {
  const status = useSystemStatus();
  return (
    <div>
      <PageHeader title="System & updates" description="Where career-ops lives, which AI command this app uses, and the health of your setup." />
      <Folders />
      <Agent />
      {!status.data?.codeRootProblem && (
        <>
          <SetupCheck />
          <HealthCheck />
          <Updates />
        </>
      )}
      {status.data && (
        <Card>
          <CardHeader title="About this app" />
          <Row label="Career Ops UI">v{status.data.ui.version}</Row>
          <Row label="career-ops">{status.data.careerOpsVersion ? `v${status.data.careerOpsVersion}` : '—'}</Row>
          <Row label="This app's own data"><Mono>{status.data.ui.stateDir}</Mono><div className="mt-0.5 text-[12.5px] text-muted">Run logs, conversations and file history. Nothing here is inside career-ops.</div></Row>
        </Card>
      )}
    </div>
  );
}
