// Today: the first screen. What needs attention, and the fastest way to start.
import { ArrowRight, Bot, Briefcase, Inbox, Radar, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { JobStatusBadge } from '../components/status.tsx';
import { Button, Callout, Card, CardHeader, cx, Input, Page, PageHeader } from '../components/ui.tsx';
import { errorMessage } from '../lib/api.ts';
import { timeAgo } from '../lib/format.ts';
import { useDoctor, useJobs, useSessions, useStartSession, useSystemStatus } from '../lib/queries.ts';
import { TodaySummary } from './today-summary.tsx';

function QuickEvaluate() {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const start = useStartSession();
  const navigate = useNavigate();
  const isUrl = /^https?:\/\/\S+$/i.test(value.trim());
  const go = async () => {
    const v = value.trim();
    if (!v) return;
    setError(null);
    try {
      const res = await start.mutateAsync({ modeId: 'auto-pipeline', inputs: isUrl ? { url: v } : { jd: v }, scope: 'write' });
      navigate(`/assistant/${res.session.id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Card className="mb-5 border-accent/40">
      <div className="flex items-center gap-2 text-[15px] font-semibold"><Sparkles className="size-4 text-accent" />Evaluate a job posting</div>
      <p className="mt-1 text-[13px] text-muted">Paste a posting's address. You get a scored report, a tailored CV and a tracker entry. Nothing is ever sent to the employer.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Input value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void go()} placeholder="https://company.com/careers/role…" className="min-w-[260px] flex-1" />
        <Button variant="primary" loading={start.isPending} disabled={!value.trim()} onClick={() => void go()}>Evaluate</Button>
        <Link to="/assistant/new/auto-pipeline"><Button>Paste job text instead</Button></Link>
      </div>
      {value.trim() && !isUrl && <p className="mt-1.5 text-[12.5px] text-muted">That does not look like a web address, so it will be treated as the job description text.</p>}
      {error && <Callout tone="danger" className="mt-3">{error}</Callout>}
    </Card>
  );
}

const SHORTCUTS = [
  { to: '/inbox', icon: Inbox, label: 'Inbox', text: 'Postings waiting for a decision' },
  { to: '/scan', icon: Radar, label: 'Scan for new jobs', text: 'Check your tracked companies' },
  { to: '/applications', icon: Briefcase, label: 'Applications', text: 'Update statuses, follow up' },
  { to: '/assistant', icon: Bot, label: 'Ask the assistant', text: 'Any workflow, in your words' },
];

function Recent() {
  const sessions = useSessions();
  const jobs = useJobs({ kind: 'tool', refetchMs: 6000 });
  const recentSessions = (sessions.data ?? []).slice(0, 5);
  const recentJobs = (jobs.data ?? []).slice(0, 5);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Recent conversations" actions={<Link to="/assistant" className="text-[13px] font-medium text-accent hover:underline">All</Link>} />
        {recentSessions.length === 0 && <p className="text-[13px] text-muted">No AI runs yet. Evaluate a posting above to start one.</p>}
        {recentSessions.map((s) => (
          <Link key={s.id} to={`/assistant/${s.id}`} className="flex items-center gap-2 border-b border-line py-2 text-[13.5px] last:border-b-0 hover:text-accent">
            <span className="min-w-0 flex-1 truncate font-medium">{s.title}</span>
            <JobStatusBadge status={s.status} />
            <span className="w-20 shrink-0 text-right text-[12.5px] text-muted">{timeAgo(s.updatedAt)}</span>
          </Link>
        ))}
      </Card>
      <Card>
        <CardHeader title="Recent tool runs" actions={<Link to="/activity" className="text-[13px] font-medium text-accent hover:underline">All</Link>} />
        {recentJobs.length === 0 && <p className="text-[13px] text-muted">Scans and other tools you run will be listed here.</p>}
        {recentJobs.map((j) => (
          <Link key={j.id} to={`/activity/${j.id}`} className="flex items-center gap-2 border-b border-line py-2 text-[13.5px] last:border-b-0 hover:text-accent">
            <span className="min-w-0 flex-1 truncate font-medium">{j.title}</span>
            <JobStatusBadge status={j.status} />
            <span className="w-20 shrink-0 text-right text-[12.5px] text-muted">{timeAgo(j.startedAt ?? j.createdAt)}</span>
          </Link>
        ))}
      </Card>
    </div>
  );
}

export default function Today() {
  const status = useSystemStatus();
  const doctor = useDoctor(Boolean(status.data) && !status.data?.codeRootProblem);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <Page>
      <PageHeader title={greeting} description="Your job search at a glance." />
      {status.data && !status.data.agent.resolved && (
        <Callout tone="warn" className="mb-4" title="AI workflows are not available yet" actions={<Link className="font-medium text-accent hover:underline" to="/settings/system">Fix in Settings</Link>}>
          The Claude Code CLI was not found. Scanning, the tracker and every tool still work.
        </Callout>
      )}
      {doctor.data?.onboardingNeeded && doctor.data.missing.length > 0 && (
        <Callout tone="warn" className="mb-4" title="Finish setting up" actions={<Link className="font-medium text-accent hover:underline" to="/settings">Open Settings</Link>}>
          Missing: {doctor.data.missing.join(', ')}. Evaluations need these before they can run.
        </Callout>
      )}
      {doctor.data && doctor.data.unpersonalized.length > 0 && (
        <Callout tone="warn" className="mb-4" title="Evaluations would score against template targeting" actions={<Link className="font-medium text-accent hover:underline" to="/settings/file/targeting">Personalize</Link>}>
          {doctor.data.unpersonalized.map((u) => u.path).join(' and ')} still {doctor.data.unpersonalized.length === 1 ? 'holds' : 'hold'} the shipped template, so scores would reflect someone else's goals.
        </Callout>
      )}
      <QuickEvaluate />
      <TodaySummary />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SHORTCUTS.map((s) => (
          <Link key={s.to} to={s.to} className={cx('group flex items-center gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-card transition-colors hover:border-accent')}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-soft-ink"><s.icon className="size-[18px]" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold group-hover:text-accent">{s.label}</span>
              <span className="block truncate text-[12.5px] text-muted">{s.text}</span>
            </span>
            <ArrowRight className="size-4 text-muted group-hover:text-accent" />
          </Link>
        ))}
      </div>
      <Recent />
    </Page>
  );
}
