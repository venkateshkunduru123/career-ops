// Pieces shared by the Inbox, Applications and Reports pages.
import { Check, ChevronDown, Search, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { StatusBadge } from '../../components/status.tsx';
import { useToast } from '../../components/toast.tsx';
import { Badge, Button, cx, Dialog, Field, Input, type Tone } from '../../components/ui.tsx';
import { orderedStates, useSetStatus, type StateDef, type StatusResult, type TrackerRow } from './api.ts';

// ---- popover menu ------------------------------------------------------------

/**
 * A menu anchored to a button. It is drawn on top of the page (not inside the
 * table or board it was opened from), so a scrolling container cannot clip it.
 */
export function Menu({ anchor, onClose, children, width = 248 }: { anchor: HTMLElement | null; onClose: () => void; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const height = ref.current?.offsetHeight ?? 320;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = r.bottom + 4;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, r.top - height - 4) : below;
    setPos({ left, top });
  }, [anchor, width]);
  useEffect(() => {
    if (!anchor) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node) || anchor.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onScroll = (e: Event) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onClose);
    };
  }, [anchor, onClose]);
  if (!anchor) return null;
  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width }}
      className="animate-in fixed z-[55] max-h-[min(420px,calc(100vh-16px))] overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-pop"
    >
      {children}
    </div>,
    document.body,
  );
}

export function MenuItem({ onClick, children, active, hint, danger }: { onClick: () => void; children: ReactNode; active?: boolean; hint?: ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cx('flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13.5px] hover:bg-surface-2', danger && 'text-danger')}
    >
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">{active && <Check className="size-4 text-accent" />}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{children}</span>
        {hint && <span className="block text-[12px] leading-snug text-muted">{hint}</span>}
      </span>
    </button>
  );
}

// ---- undo bar ----------------------------------------------------------------

type UndoState = { id: number; message: string; onUndo: () => void } | null;

/**
 * A short-lived bar with an Undo button, for an action that was applied at
 * once. Returns the element to render and a function that shows it.
 */
export function useUndoBar(): [ReactNode, (message: string, onUndo: () => void) => void] {
  const [state, setState] = useState<UndoState>(null);
  const counter = useRef(0);
  useEffect(() => {
    if (!state) return;
    const timer = window.setTimeout(() => setState((s) => (s?.id === state.id ? null : s)), 9000);
    return () => window.clearTimeout(timer);
  }, [state]);
  const show = useCallback((message: string, onUndo: () => void) => setState({ id: ++counter.current, message, onUndo }), []);
  const node = state
    ? createPortal(
        <div className="no-print pointer-events-none fixed inset-x-0 bottom-5 z-[58] flex justify-center px-4" aria-live="polite">
          <div className="animate-in pointer-events-auto flex max-w-xl items-center gap-3 rounded-xl border border-line bg-surface py-2 pl-4 pr-2 text-[13.5px] shadow-pop">
            <span className="min-w-0 flex-1 truncate">{state.message}</span>
            <Button
              size="sm"
              icon={<Undo2 className="size-4" />}
              onClick={() => {
                const undo = state.onUndo;
                setState(null);
                undo();
              }}
            >
              Undo
            </Button>
            <button type="button" aria-label="Dismiss" className="flex size-7 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink" onClick={() => setState(null)}>
              <X className="size-4" />
            </button>
          </div>
        </div>,
        document.body,
      )
    : null;
  return [node, show];
}

// ---- status picker -----------------------------------------------------------

function describe(result: StatusResult): string {
  if (result.undone) return `#${result.num} is back to ${result.newStatus}.`;
  if (!result.changed) return `#${result.num} was already ${result.newStatus}.`;
  return `#${result.num} is now ${result.newStatus}.${result.followupSeeded ? ' A first follow-up date was scheduled.' : ''}`;
}

/**
 * Applies a status change and offers to undo it. `showUndo` comes from
 * useUndoBar() of the page, so one bar serves every picker on it.
 */
export function useStatusChanger(showUndo?: (message: string, onUndo: () => void) => void) {
  const setStatus = useSetStatus();
  const toast = useToast();
  const change = useCallback(
    async (row: TrackerRow, status: string, extra: { note?: string; on?: string } = {}) => {
      try {
        const result = await setStatus.mutateAsync({ row, status, ...extra });
        if (result.warning) toast.info(result.warning);
        if (result.changed && result.oldStatus !== result.newStatus && showUndo) {
          showUndo(describe(result), () => {
            setStatus.mutateAsync({ row, undo: true }).then((r) => toast.ok(describe(r)), (err) => toast.error(err));
          });
        } else {
          toast.ok(describe(result));
        }
        return true;
      } catch (err) {
        toast.error(err);
        return false;
      }
    },
    [setStatus, toast, showUndo],
  );
  return { change, pending: setStatus.isPending };
}

/** The status of one application as a button that opens the list of statuses. */
export function StatusPicker({ row, states, onChange, disabled, compact }: {
  row: TrackerRow; states: StateDef[]; onChange: (row: TrackerRow, status: string, extra?: { note?: string; on?: string }) => Promise<boolean> | void; disabled?: boolean; compact?: boolean;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [detail, setDetail] = useState(false);
  const close = useCallback(() => setAnchor(null), []);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        title="Change status"
        onClick={(e) => setAnchor((a) => (a ? null : e.currentTarget))}
        className={cx('inline-flex items-center gap-0.5 rounded-md transition-colors hover:bg-surface-2 disabled:opacity-60', compact ? 'p-0' : 'py-0.5 pl-0.5 pr-1')}
      >
        <StatusBadge status={row.status} />
        <ChevronDown className="size-3.5 text-muted" aria-hidden />
      </button>
      <Menu anchor={anchor} onClose={close}>
        <div className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted">Move #{row.num} to</div>
        {orderedStates(states).map((s) => (
          <MenuItem
            key={s.id}
            active={s.label === row.status}
            hint={s.description}
            onClick={() => {
              close();
              if (s.label !== row.status) void onChange(row, s.label);
            }}
          >
            {s.label === 'SKIP' ? 'Skip' : s.label}
          </MenuItem>
        ))}
        <div className="my-1 border-t border-line" />
        <MenuItem
          onClick={() => {
            close();
            setDetail(true);
          }}
          hint="When it happened earlier than today, or to record why"
        >
          With a note or a date…
        </MenuItem>
      </Menu>
      {detail && <StatusDialog row={row} states={states} onClose={() => setDetail(false)} onChange={onChange} />}
    </>
  );
}

function StatusDialog({ row, states, onClose, onChange }: {
  row: TrackerRow; states: StateDef[]; onClose: () => void; onChange: (row: TrackerRow, status: string, extra?: { note?: string; on?: string }) => Promise<boolean> | void;
}) {
  const [status, setStatus] = useState(row.status);
  const [note, setNote] = useState('');
  const [on, setOn] = useState('');
  const [busy, setBusy] = useState(false);
  const today = new Date().toLocaleDateString('en-CA');
  const submit = async () => {
    setBusy(true);
    const ok = await onChange(row, status, { note: note.trim() || undefined, on: on || undefined });
    setBusy(false);
    if (ok !== false) onClose();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Update ${row.company}`}
      description={row.role}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={status === row.status && !note.trim()} onClick={() => void submit()}>Save</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <div className="mb-1.5 text-[13px] font-medium text-ink-2">Status</div>
          <div className="flex flex-wrap gap-1.5">
            {orderedStates(states).map((s) => (
              <button
                key={s.id}
                type="button"
                title={s.description}
                onClick={() => setStatus(s.label)}
                className={cx('rounded-lg border px-2 py-1 text-[13px] font-medium transition-colors', status === s.label ? 'border-accent bg-accent-soft text-accent-soft-ink' : 'border-line-strong text-ink-2 hover:bg-surface-2')}
              >
                {s.label === 'SKIP' ? 'Skip' : s.label}
              </button>
            ))}
          </div>
        </div>
        <Field label="Note (optional)" help="Added to this application's notes.">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. Recruiter screen booked for Thursday" />
        </Field>
        <Field label="When did it happen? (optional)" help="Leave empty for today. Used for the timing statistics.">
          <Input type="date" value={on} max={today} onChange={(e) => setOn(e.target.value)} disabled={status === row.status} className="max-w-[200px]" />
        </Field>
      </div>
    </Dialog>
  );
}

// ---- filters and badges ------------------------------------------------------

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={cx('relative', className)}>
      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" aria-hidden />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-8" aria-label={placeholder} />
    </div>
  );
}

export function FilterChip({ active, onClick, children, count }: { active: boolean; onClick: () => void; children: ReactNode; count?: number }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx('inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-medium transition-colors', active ? 'border-accent bg-accent-soft text-accent-soft-ink' : 'border-line-strong bg-surface text-ink-2 hover:bg-surface-2')}
    >
      {children}
      {count !== undefined && <span className={cx('tabular text-[11.5px]', active ? 'text-accent-soft-ink' : 'text-muted')}>{count}</span>}
    </button>
  );
}

const DECISION_TONE: Record<string, Tone> = { apply: 'ok', consider: 'accent', 'research first': 'warn', skip: 'neutral' };

export function DecisionBadge({ decision }: { decision: string | null | undefined }) {
  if (!decision) return <span className="text-muted">—</span>;
  return <Badge tone={DECISION_TONE[decision.trim().toLowerCase()] ?? 'neutral'}>{decision}</Badge>;
}

export function LegitimacyBadge({ tier }: { tier: string | null | undefined }) {
  if (!tier) return <span className="text-muted">—</span>;
  const t = tier.trim().toLowerCase();
  const tone: Tone = t.startsWith('high') ? 'ok' : t.includes('caution') ? 'warn' : t.includes('suspicious') ? 'danger' : 'neutral';
  return <Badge tone={tone} title="How genuine the posting looks (Block G of the report)">{tier}</Badge>;
}

/** Column header that sorts when clicked. */
export function SortTh<K extends string>({ label, sortKey, sort, onSort, align, className }: {
  label: string; sortKey: K; sort: { key: K; dir: 'asc' | 'desc' }; onSort: (key: K) => void; align?: 'left' | 'right'; className?: string;
}) {
  const active = sort.key === sortKey;
  return (
    <th
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cx('sticky top-0 border-b border-line bg-surface-2 px-3 py-2 text-[12px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap', align === 'right' ? 'text-right' : 'text-left', className)}
    >
      <button type="button" onClick={() => onSort(sortKey)} className={cx('inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink', active && 'text-ink')}>
        {label}
        <span className="w-2 text-[10px]" aria-hidden>{active ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
      </button>
    </th>
  );
}

export function useSort<K extends string>(initial: { key: K; dir: 'asc' | 'desc' }, descFirst: K[] = []) {
  const [sort, setSort] = useState(initial);
  const onSort = useCallback(
    (key: K) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: descFirst.includes(key) ? 'desc' : 'asc' })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return { sort, onSort };
}
