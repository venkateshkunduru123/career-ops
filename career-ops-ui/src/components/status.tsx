// Badges for the things that have a state: applications, jobs, scores.
import { Badge, type Tone } from './ui.tsx';
import type { JobStatus } from '../../shared/types.ts';

/** Colour for each canonical career-ops application state (templates/states.yml). */
export const APPLICATION_STATES: Array<{ id: string; label: string; tone: Tone; terminal?: boolean; hint: string }> = [
  { id: 'Evaluated', label: 'Evaluated', tone: 'neutral', hint: 'Report done, decision pending' },
  { id: 'Applied', label: 'Applied', tone: 'info', hint: 'Application sent' },
  { id: 'Responded', label: 'Responded', tone: 'violet', hint: 'The company replied' },
  { id: 'Assessment', label: 'Assessment', tone: 'warn', hint: 'Online assessment or async screening' },
  { id: 'Interview', label: 'Interview', tone: 'accent', hint: 'In an interview process' },
  { id: 'Offer', label: 'Offer', tone: 'ok', hint: 'Offer received' },
  { id: 'Hired', label: 'Hired', tone: 'ok', terminal: true, hint: 'Offer accepted' },
  { id: 'Rejected', label: 'Rejected', tone: 'danger', terminal: true, hint: 'Rejected by the company' },
  { id: 'Discarded', label: 'Discarded', tone: 'neutral', terminal: true, hint: 'Discarded by you, or the posting closed' },
  { id: 'SKIP', label: 'Skip', tone: 'neutral', terminal: true, hint: 'Does not fit, not applying' },
];

export function applicationTone(status: string): Tone {
  const found = APPLICATION_STATES.find((s) => s.id.toLowerCase() === status.trim().toLowerCase());
  return found?.tone ?? 'neutral';
}

export function StatusBadge({ status }: { status: string }) {
  const found = APPLICATION_STATES.find((s) => s.id.toLowerCase() === status.trim().toLowerCase());
  return <Badge tone={found?.tone ?? 'neutral'} title={found?.hint}>{found?.label ?? (status || '—')}</Badge>;
}

/** A 0–5 evaluation score. career-ops recommends against applying below 4.0. */
export function ScoreBadge({ score }: { score: string | number | null | undefined }) {
  const n = typeof score === 'number' ? score : Number.parseFloat(String(score ?? ''));
  if (!Number.isFinite(n)) return <span className="text-muted">—</span>;
  const tone: Tone = n >= 4.5 ? 'ok' : n >= 4 ? 'accent' : n >= 3.5 ? 'warn' : 'neutral';
  return <Badge tone={tone} className="tabular" title={n >= 4 ? 'Strong enough to apply' : 'Below the 4.0 bar career-ops recommends for applying'}>{n.toFixed(1)}</Badge>;
}

const JOB_TONE: Record<JobStatus, Tone> = {
  queued: 'neutral', running: 'info', succeeded: 'ok', failed: 'danger', cancelled: 'neutral', interrupted: 'warn',
};
const JOB_LABEL: Record<JobStatus, string> = {
  queued: 'Queued', running: 'Running', succeeded: 'Done', failed: 'Failed', cancelled: 'Stopped', interrupted: 'Interrupted',
};

export function JobStatusBadge({ status }: { status: JobStatus | 'idle' }) {
  if (status === 'idle') return <Badge>Idle</Badge>;
  return (
    <Badge tone={JOB_TONE[status]}>
      {status === 'running' && <span className="size-1.5 rounded-full bg-current animate-pulse-soft" aria-hidden />}
      {JOB_LABEL[status]}
    </Badge>
  );
}
