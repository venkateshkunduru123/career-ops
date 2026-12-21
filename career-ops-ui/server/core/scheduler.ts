// Recurring scans, run by this app while it is open.
//
// Deliberately small and honest: a timer in the server process looks at the
// saved schedules a few times a minute and starts the ordinary `scan` tool
// when one is due. Nothing runs while the app is closed. A schedule that came
// due in the meantime runs ONCE after the next start, never once per missed
// slot, because the next run time is always computed from "now".
//
// State lives in this app's state folder (schedules.json), never in the
// career-ops data root.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ensureStateDir } from '../config.ts';
import { getJob, listJobs } from './jobs.ts';
import { HttpError } from './paths.ts';
import { startToolJob, type ToolValues } from './tools.ts';
import type { JobRecord } from '../../shared/types.ts';

export type ScheduleTiming =
  | { kind: 'interval'; every: number; unit: 'minutes' | 'hours' | 'days' }
  | { kind: 'weekly'; weekdays: number[]; time: string };

export type ScheduleOptions = { company?: string; since?: number; verify?: boolean; dryRun?: boolean };

export type Schedule = {
  id: string;
  name: string;
  enabled: boolean;
  timing: ScheduleTiming;
  options: ScheduleOptions;
  createdAt: string;
  lastRunAt: string | null;
  lastJobId: string | null;
  /** Why the last attempt did not start a scan, when it did not. */
  lastNote: string | null;
  nextRunAt: string | null;
};

const TICK_MS = 20_000;
const UNIT_MS = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 } as const;
/** Shortest interval accepted. Lowered only for testing, through the environment. */
const MIN_INTERVAL_MIN = Math.max(1, Number(process.env.CAREER_OPS_UI_SCHEDULE_MIN_MINUTES) || 15);

const file = () => path.join(ensureStateDir(), 'schedules.json');

let cache: Schedule[] | null = null;
let timer: NodeJS.Timeout | null = null;
let ticking = false;

function load(): Schedule[] {
  if (cache) return cache;
  let list: Schedule[] = [];
  if (existsSync(file())) {
    try {
      const stored = JSON.parse(readFileSync(file(), 'utf8'));
      if (Array.isArray(stored?.schedules)) list = stored.schedules.filter((s: any) => s && typeof s.id === 'string' && s.timing);
    } catch {
      // An unreadable file must not stop the app. It is kept aside, not overwritten blindly.
      try {
        renameSync(file(), `${file()}.unreadable-${Date.now()}`);
      } catch {
        /* nothing more to do */
      }
    }
  }
  cache = list;
  return list;
}

function save(): void {
  const tmp = `${file()}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ version: 1, schedules: load() }, null, 2) + '\n', 'utf8');
  renameSync(tmp, file());
}

// ---- timing ------------------------------------------------------------------

/** The first run time strictly after `from`. */
export function nextRun(timing: ScheduleTiming, from: Date): Date {
  if (timing.kind === 'interval') return new Date(from.getTime() + timing.every * UNIT_MS[timing.unit]);
  const [h, m] = timing.time.split(':').map(Number);
  // Local time on purpose: "weekdays at 08:00" means the person's own clock.
  for (let add = 0; add <= 7; add++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + add, h, m, 0, 0);
    if (d.getTime() > from.getTime() && timing.weekdays.includes(d.getDay())) return d;
  }
  return new Date(from.getTime() + 7 * UNIT_MS.days);
}

// ---- validation --------------------------------------------------------------

function cleanTiming(input: any): ScheduleTiming {
  if (input?.kind === 'interval') {
    const every = Number(input.every);
    const unit = input.unit;
    if (unit !== 'minutes' && unit !== 'hours' && unit !== 'days') throw new HttpError(400, 'bad_schedule', 'Choose hours or days for the interval.');
    if (!Number.isInteger(every) || every < 1) throw new HttpError(400, 'bad_schedule', 'The interval must be a whole number of at least 1.');
    const minutes = (every * UNIT_MS[unit as keyof typeof UNIT_MS]) / 60_000;
    if (minutes < MIN_INTERVAL_MIN) throw new HttpError(400, 'bad_schedule', `Scans cannot be scheduled more often than every ${MIN_INTERVAL_MIN} minutes: job boards block clients that ask too often.`);
    if (minutes > 365 * 24 * 60) throw new HttpError(400, 'bad_schedule', 'That interval is longer than a year.');
    return { kind: 'interval', every, unit };
  }
  if (input?.kind === 'weekly') {
    const days = Array.isArray(input.weekdays) ? [...new Set((input.weekdays as unknown[]).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() : [];
    if (days.length === 0) throw new HttpError(400, 'bad_schedule', 'Choose at least one day of the week.');
    const time = String(input.time ?? '');
    const match = /^(\d{2}):(\d{2})$/.exec(time);
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) throw new HttpError(400, 'bad_schedule', 'Give the time as HH:MM, for example 08:30.');
    return { kind: 'weekly', weekdays: days, time };
  }
  throw new HttpError(400, 'bad_schedule', 'Choose how often the scan should run.');
}

function cleanOptions(input: any): ScheduleOptions {
  const out: ScheduleOptions = {};
  const company = typeof input?.company === 'string' ? input.company.trim() : '';
  if (company) {
    if (company.length > 120 || /[\0\r\n]/.test(company) || company.startsWith('-')) throw new HttpError(400, 'bad_schedule', 'That company name is not valid.');
    out.company = company;
  }
  if (input?.since !== undefined && input.since !== null && input.since !== '') {
    const since = Number(input.since);
    if (!Number.isInteger(since) || since < 1 || since > 365) throw new HttpError(400, 'bad_schedule', '"Only postings from the last N days" must be between 1 and 365.');
    out.since = since;
  }
  if (input?.verify === true) out.verify = true;
  if (input?.dryRun === true) out.dryRun = true;
  return out;
}

function cleanName(input: unknown): string {
  const name = typeof input === 'string' ? input.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new HttpError(400, 'bad_schedule', 'Give the schedule a name.');
  if (name.length > 80) throw new HttpError(400, 'bad_schedule', 'The name is too long (80 characters at most).');
  return name;
}

// ---- running -----------------------------------------------------------------

/** The scan that is running right now, if any (started here or anywhere else in the app). */
export function runningScan(): JobRecord | null {
  return listJobs({ kind: 'tool' }).find((j) => j.meta?.toolId === 'scan' && !j.endedAt) ?? null;
}

function scanValues(options: ScheduleOptions): ToolValues {
  return {
    company: options.company ?? '',
    since: options.since ?? '',
    verify: options.verify === true,
    dryRun: options.dryRun === true,
    quiet: true,
  };
}

/** Start the scan for one schedule now. The caller has checked that no scan is running. */
function fire(schedule: Schedule, now: Date): JobRecord | null {
  try {
    // career-ops skips its interactive suggestions when a scan says it was started by a schedule.
    const job = startToolJob('scan', scanValues(schedule.options), `Scheduled scan: ${schedule.name}`, { env: { CAREER_OPS_SCAN_TRIGGER: 'schedule' } });
    schedule.lastRunAt = now.toISOString();
    schedule.lastJobId = job.id;
    schedule.lastNote = null;
    return job;
  } catch (err) {
    schedule.lastNote = `Could not start: ${err instanceof Error ? err.message : String(err)}`;
    return null;
  }
}

/** One pass over the schedules. Exported so a test can drive time itself. */
export function tick(now = new Date()): void {
  if (ticking) return;
  ticking = true;
  try {
    const list = load();
    let changed = false;
    for (const schedule of list) {
      if (!schedule.enabled) continue;
      if (!schedule.nextRunAt) {
        schedule.nextRunAt = nextRun(schedule.timing, now).toISOString();
        changed = true;
        continue;
      }
      if (new Date(schedule.nextRunAt).getTime() > now.getTime()) continue;
      // Due. Whatever happens next, the following run is counted from now, so
      // slots missed while the app was closed collapse into this single run.
      if (runningScan()) {
        // Never two scans at once. Stay due and start as soon as the other one ends.
        const note = 'Waiting: another scan is running.';
        if (schedule.lastNote !== note) {
          schedule.lastNote = note;
          changed = true;
        }
        continue;
      }
      schedule.nextRunAt = nextRun(schedule.timing, now).toISOString();
      fire(schedule, now);
      changed = true;
      // The scan just started now counts as running for the schedules after this one.
    }
    if (changed) save();
  } finally {
    ticking = false;
  }
}

export function startScheduler(): void {
  if (timer) return;
  timer = setInterval(() => {
    try {
      tick();
    } catch (err) {
      console.error('scheduler:', err);
    }
  }, TICK_MS);
  timer.unref?.();
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

// ---- CRUD --------------------------------------------------------------------

export type ScheduleView = Schedule & { lastJob: Pick<JobRecord, 'id' | 'status' | 'summary' | 'endedAt'> | null };

function view(schedule: Schedule): ScheduleView {
  const job = schedule.lastJobId ? getJob(schedule.lastJobId) : null;
  return { ...schedule, lastJob: job ? { id: job.id, status: job.status, summary: job.summary, endedAt: job.endedAt } : null };
}

export function listSchedules(): ScheduleView[] {
  return load().map(view);
}

export function schedulerInfo(): { minIntervalMinutes: number; tickSeconds: number; running: boolean } {
  return { minIntervalMinutes: MIN_INTERVAL_MIN, tickSeconds: TICK_MS / 1000, running: Boolean(timer) };
}

function find(id: string): Schedule {
  const schedule = load().find((s) => s.id === id);
  if (!schedule) throw new HttpError(404, 'no_schedule', 'That schedule no longer exists.');
  return schedule;
}

export function createSchedule(input: any): ScheduleView {
  const list = load();
  if (list.length >= 20) throw new HttpError(400, 'too_many', 'There are already 20 schedules. Delete one first.');
  const now = new Date();
  const timing = cleanTiming(input?.timing);
  const enabled = input?.enabled !== false;
  const schedule: Schedule = {
    id: randomUUID(),
    name: cleanName(input?.name),
    enabled,
    timing,
    options: cleanOptions(input?.options),
    createdAt: now.toISOString(),
    lastRunAt: null,
    lastJobId: null,
    lastNote: null,
    nextRunAt: enabled ? nextRun(timing, now).toISOString() : null,
  };
  list.push(schedule);
  save();
  return view(schedule);
}

export function updateSchedule(id: string, input: any): ScheduleView {
  const schedule = find(id);
  const now = new Date();
  if (input?.name !== undefined) schedule.name = cleanName(input.name);
  if (input?.options !== undefined) schedule.options = cleanOptions(input.options);
  let retime = false;
  if (input?.timing !== undefined) {
    schedule.timing = cleanTiming(input.timing);
    retime = true;
  }
  if (input?.enabled !== undefined) {
    const enabled = input.enabled === true;
    if (enabled !== schedule.enabled) retime = true;
    schedule.enabled = enabled;
  }
  if (retime) {
    schedule.nextRunAt = schedule.enabled ? nextRun(schedule.timing, now).toISOString() : null;
    schedule.lastNote = null;
  }
  save();
  return view(schedule);
}

export function deleteSchedule(id: string): void {
  find(id);
  cache = load().filter((s) => s.id !== id);
  save();
}

export function runScheduleNow(id: string): { schedule: ScheduleView; job: JobRecord } {
  const schedule = find(id);
  const busy = runningScan();
  if (busy) throw new HttpError(409, 'scan_running', 'A scan is already running. Wait for it to finish, or stop it on the Scan tab.');
  const now = new Date();
  const job = fire(schedule, now);
  // An interval counts from the run that just started, so it does not fire again right behind it.
  if (job && schedule.enabled && schedule.timing.kind === 'interval') schedule.nextRunAt = nextRun(schedule.timing, now).toISOString();
  save();
  if (!job) throw new HttpError(500, 'start_failed', schedule.lastNote ?? 'The scan could not be started.');
  return { schedule: view(schedule), job };
}
