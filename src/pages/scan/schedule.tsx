// Schedule: recurring scans run by this app while it is open.
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { JobStatusBadge } from '../../components/status.tsx';
import { useToast } from '../../components/toast.tsx';
import {
  Badge, Button, Callout, Card, ConfirmDialog, cx, Dialog, EmptyState, ErrorBlock, Field, IconButton, Input, LoadingBlock, Segmented, Select, Switch,
} from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import { formatDateTime, timeAgo } from '../../lib/format.ts';
import { describeTiming, useOverview, useSchedules, WEEKDAYS, type Schedule, type ScheduleOptions, type ScheduleTiming } from './shared.ts';

function untilText(iso: string | null, now: string): string {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - new Date(now).getTime();
  if (ms <= 0) return 'due now';
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'in under a minute';
  if (min < 60) return `in ${min} min`;
  const h = Math.round(min / 60);
  if (h < 36) return `in ${h} h`;
  return `in ${Math.round(h / 24)} days`;
}

function optionsText(o: ScheduleOptions): string {
  const parts = [o.company ? `only ${o.company}` : 'all enabled companies'];
  if (o.since) parts.push(`postings from the last ${o.since} days`);
  if (o.verify) parts.push('verifies postings');
  if (o.dryRun) parts.push('preview only, saves nothing');
  return parts.join(' · ');
}

type Draft = {
  name: string; kind: 'interval' | 'weekly'; every: string; unit: 'hours' | 'days'; weekdays: number[]; time: string;
  company: string; since: string; verify: boolean; dryRun: boolean;
};

function draftFrom(s: Schedule | null): Draft {
  const t = s?.timing;
  return {
    name: s?.name ?? '',
    kind: t?.kind ?? 'weekly',
    every: t?.kind === 'interval' ? String(t.every) : '1',
    unit: t?.kind === 'interval' && t.unit !== 'minutes' ? t.unit : 'days',
    weekdays: t?.kind === 'weekly' ? t.weekdays : [1, 2, 3, 4, 5],
    time: t?.kind === 'weekly' ? t.time : '08:00',
    company: s?.options.company ?? '',
    since: s?.options.since ? String(s.options.since) : '',
    verify: s?.options.verify ?? false,
    dryRun: s?.options.dryRun ?? false,
  };
}

function Editor({ schedule, companies, onClose, onSaved }: { schedule: Schedule | null; companies: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Draft>(() => draftFrom(schedule));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<Draft>) => setD((s) => ({ ...s, ...p }));
  // A schedule made outside this form (every N minutes) keeps its timing unless it is changed here.
  const keepsMinutes = schedule?.timing.kind === 'interval' && schedule.timing.unit === 'minutes';
  const [retime, setRetime] = useState(!keepsMinutes);

  const save = async () => {
    setSaving(true);
    setError(null);
    const timing: ScheduleTiming = d.kind === 'interval' ? { kind: 'interval', every: Number(d.every), unit: d.unit } : { kind: 'weekly', weekdays: d.weekdays, time: d.time };
    const body = {
      name: d.name,
      ...(retime ? { timing } : {}),
      options: { company: d.company.trim(), since: d.since.trim() === '' ? undefined : Number(d.since), verify: d.verify, dryRun: d.dryRun },
    };
    try {
      if (schedule) await api.patch(`/scan/schedules/${schedule.id}`, body);
      else await api.post('/scan/schedules', body);
      toast.ok(schedule ? 'Schedule updated.' : 'Schedule created.');
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={schedule ? 'Edit schedule' : 'New schedule'}
      description="The scan runs only while this app is running."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={saving} onClick={() => void save()}>{schedule ? 'Save' : 'Create schedule'}</Button></>}
    >
      <div className="space-y-4">
        <Field label="Name" required>
          <Input value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Morning scan" autoFocus maxLength={80} />
        </Field>

        <div>
          <div className="mb-1 text-[13px] font-medium text-ink-2">When</div>
          {keepsMinutes && !retime ? (
            <div className="flex flex-wrap items-center gap-3 text-[13.5px]">
              <span>{describeTiming(schedule!.timing)}</span>
              <Button size="sm" onClick={() => setRetime(true)}>Change</Button>
            </div>
          ) : (
            <>
              <Segmented value={d.kind} onChange={(kind) => patch({ kind })} options={[{ value: 'weekly', label: 'On chosen days at a time' }, { value: 'interval', label: 'Every so often' }]} />
              {d.kind === 'weekly' ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <div className="flex gap-1" role="group" aria-label="Days of the week">
                    {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                      const on = d.weekdays.includes(day);
                      return (
                        <button key={day} type="button" aria-pressed={on} onClick={() => patch({ weekdays: on ? d.weekdays.filter((x) => x !== day) : [...d.weekdays, day] })} className={cx('h-9 w-11 rounded-lg border text-[13px] font-medium transition-colors', on ? 'border-accent bg-accent-soft text-accent-soft-ink' : 'border-line-strong text-muted hover:bg-surface-2')}>
                          {WEEKDAYS[day]}
                        </button>
                      );
                    })}
                  </div>
                  <label className="flex items-center gap-2 text-[13.5px] text-ink-2">at<Input type="time" value={d.time} onChange={(e) => patch({ time: e.target.value })} className="w-[120px]" /></label>
                </div>
              ) : (
                <div className="mt-3 flex items-center gap-2 text-[13.5px] text-ink-2">
                  Every
                  <Input type="number" min={1} value={d.every} onChange={(e) => patch({ every: e.target.value })} className="w-20" aria-label="How many" />
                  <Select value={d.unit} onChange={(e) => patch({ unit: e.target.value as Draft['unit'] })} className="w-28" aria-label="Unit"><option value="hours">hours</option><option value="days">days</option></Select>
                  <span className="text-muted">counted from the previous run</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Only one company (optional)" help="Leave empty to scan every enabled company.">
            <Input value={d.company} onChange={(e) => patch({ company: e.target.value })} list="schedule-company-names" autoComplete="off" />
            <datalist id="schedule-company-names">{companies.map((n) => <option key={n} value={n} />)}</datalist>
          </Field>
          <Field label="Only postings from the last N days (optional)" help="For example 7. Empty means no limit.">
            <Input type="number" min={1} max={365} value={d.since} onChange={(e) => patch({ since: e.target.value })} />
          </Field>
          <Switch checked={d.verify} onChange={(verify) => patch({ verify })} label="Verify postings are still open" description="Slower, and may open a hidden browser." />
          <Switch checked={d.dryRun} onChange={(dryRun) => patch({ dryRun })} label="Preview only" description="Runs the scan but saves nothing. Useful to try a schedule out." />
        </div>
        {error && <Callout tone="danger" title="Could not save">{error}</Callout>}
      </div>
    </Dialog>
  );
}

export default function SchedulePage() {
  const qc = useQueryClient();
  const toast = useToast();
  const schedules = useSchedules();
  const overview = useOverview();
  const [editing, setEditing] = useState<Schedule | 'new' | null>(null);
  const [removing, setRemoving] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['scan', 'schedules'] });

  const act = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await fn();
      toast.ok(done);
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  if (schedules.isLoading) return <LoadingBlock />;
  if (schedules.error || !schedules.data) return <ErrorBlock error={schedules.error} onRetry={() => void schedules.refetch()} />;
  const { schedules: list, running, now } = schedules.data;
  const companies = (overview.data?.portals.companies ?? []).filter((c) => c.enabled).map((c) => c.name);

  return (
    <div className="space-y-5">
      <Callout tone="info" title="Schedules run only while this app is running">
        The timer lives in this app, not in your operating system. If the app or the computer is off when a scan is due, it runs once the next time you start the app, however many times were missed. A scheduled scan never starts while another scan is running; it waits for that one to end.
      </Callout>

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-[15px] font-semibold">Your schedules</h2>
        {running && <Badge tone="info">A scan is running now</Badge>}
        <Button className="ml-auto" variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>New schedule</Button>
      </div>

      {list.length === 0 ? (
        <EmptyState icon={<CalendarClock />} title="No scheduled scans" action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>New schedule</Button>}>
          Job postings get most of their applicants in the first days. A scan every morning means you see new ones while they are fresh, without remembering to press the button.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {list.map((s) => (
            <Card key={s.id} className={cx(!s.enabled && 'opacity-75')}>
              <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold">{s.name}</span>
                    {!s.enabled && <Badge>Paused</Badge>}
                  </div>
                  <div className="mt-0.5 text-[13.5px] text-ink-2">{describeTiming(s.timing)}</div>
                  <div className="mt-0.5 text-[13px] text-muted">Scans {optionsText(s.options)}</div>
                </div>
                <div className="min-w-[190px] text-[13.5px]">
                  <div className="text-[12.5px] text-muted">Next run</div>
                  {s.enabled && s.nextRunAt ? <div>{formatDateTime(s.nextRunAt)} <span className="text-muted">({untilText(s.nextRunAt, now)})</span></div> : <div className="text-muted">Paused</div>}
                  {s.lastNote && <div className="mt-0.5 text-[12.5px] text-warn">{s.lastNote}</div>}
                </div>
                <div className="min-w-[210px] text-[13.5px]">
                  <div className="text-[12.5px] text-muted">Last run</div>
                  {s.lastRunAt ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{timeAgo(s.lastRunAt)}</span>
                      {s.lastJob ? <><JobStatusBadge status={s.lastJob.status} /><Link className="text-accent hover:underline" to={`/activity/${s.lastJob.id}`}>Open log</Link></> : <span className="text-muted">log cleared</span>}
                    </div>
                  ) : <div className="text-muted">Not yet</div>}
                </div>
                <div className="flex items-center gap-1.5">
                  <Switch checked={s.enabled} disabled={busy === s.id} onChange={(enabled) => void act(s.id, () => api.patch(`/scan/schedules/${s.id}`, { enabled }), enabled ? 'Schedule resumed.' : 'Schedule paused.')} label={<span className="sr-only">Enabled</span>} />
                  <Button size="sm" icon={<Play className="size-3.5" />} loading={busy === s.id} disabled={Boolean(running)} title={running ? 'A scan is already running' : 'Start this scan now'} onClick={() => void act(s.id, () => api.post(`/scan/schedules/${s.id}/run`), 'Scan started. Follow it on the Scan tab.')}>Run now</Button>
                  <IconButton label="Edit" onClick={() => setEditing(s)}><Pencil className="size-4" /></IconButton>
                  <IconButton label="Delete" onClick={() => setRemoving(s)}><Trash2 className="size-4" /></IconButton>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <p className="max-w-3xl text-[13px] text-muted">
        Want scans while this app is closed? Your computer's own scheduler (Task Scheduler on Windows, cron or launchd elsewhere) can run the scanner directly; career-ops explains how in its guide docs/AUTOMATION.md.
      </p>

      {editing && <Editor key={editing === 'new' ? 'new' : editing.id} schedule={editing === 'new' ? null : editing} companies={companies} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} />}
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        danger
        confirmLabel="Delete"
        title={`Delete "${removing?.name ?? ''}"?`}
        onConfirm={() => {
          const s = removing;
          setRemoving(null);
          if (s) void act(s.id, () => api.del(`/scan/schedules/${s.id}`), 'Schedule deleted.');
        }}
      >
        The schedule stops. Scans it already ran, and what they found, are not affected.
      </ConfirmDialog>
    </div>
  );
}
