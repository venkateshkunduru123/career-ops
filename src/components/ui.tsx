// The component kit. Every page is built from these, so the app looks and
// behaves like one product. Colours come only from the theme tokens in
// styles.css (bg-surface, text-muted, border-line, text-accent, …).
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';
import {
  forwardRef, useEffect, useId, useRef,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { Link } from 'react-router';

export const cx = clsx;

// ---- buttons -----------------------------------------------------------------

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap select-none transition-colors disabled:opacity-50 disabled:pointer-events-none';
const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-hover',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-surface-2',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  danger: 'bg-danger text-white hover:opacity-90',
};
const BUTTON_SIZE: Record<ButtonSize, string> = { sm: 'h-8 px-2.5 text-[13px]', md: 'h-9 px-3.5 text-sm' };

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} className={cx(BUTTON_BASE, BUTTON_VARIANT[variant], BUTTON_SIZE[size], className)} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

/** A link that looks like a button. */
export function LinkButton({ to, variant = 'secondary', size = 'md', icon, className, children }: {
  to: string; variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; className?: string; children?: ReactNode;
}) {
  return (
    <Link to={to} className={cx(BUTTON_BASE, BUTTON_VARIANT[variant], BUTTON_SIZE[size], className)}>
      {icon}
      {children}
    </Link>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink transition-colors disabled:opacity-40', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

// ---- surfaces ----------------------------------------------------------------

export function Card({ className, children, padded = true }: { className?: string; children: ReactNode; padded?: boolean }) {
  return <section className={cx('rounded-xl border border-line bg-surface shadow-card', padded && 'p-4', className)}>{children}</section>;
}

export function CardHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cx('mb-3 flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-tight">{title}</h2>
        {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="mb-5">
      {back && (
        <Link to={back.to} className="mb-2 inline-block text-[13px] text-muted hover:text-ink">
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight">{title}</h1>
          {description && <p className="mt-1.5 max-w-3xl text-[13.5px] text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/** Standard page wrapper: consistent width and padding. */
export function Page({ children, width = 'default' }: { children: ReactNode; width?: 'default' | 'wide' | 'narrow' | 'full' }) {
  const max = { default: 'max-w-6xl', wide: 'max-w-[1500px]', narrow: 'max-w-3xl', full: 'max-w-none' }[width];
  return <div className={cx('mx-auto w-full px-6 py-6', max)}>{children}</div>;
}

// ---- status ------------------------------------------------------------------

export type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info' | 'violet';

const TONE: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2',
  accent: 'bg-accent-soft text-accent-soft-ink',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  violet: 'bg-violet-soft text-violet',
};

export function Badge({ tone = 'neutral', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium leading-5 whitespace-nowrap', TONE[tone], className)}>
      {children}
    </span>
  );
}

const CALLOUT_ICON = { info: Info, ok: CheckCircle2, warn: AlertTriangle, danger: XCircle } as const;

export function Callout({ tone = 'info', title, children, actions, className }: {
  tone?: 'info' | 'ok' | 'warn' | 'danger'; title?: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string;
}) {
  const Icon = CALLOUT_ICON[tone];
  return (
    <div className={cx('flex gap-3 rounded-xl border px-3.5 py-3 text-[13.5px]', {
      'border-info/25 bg-info-soft': tone === 'info',
      'border-ok/25 bg-ok-soft': tone === 'ok',
      'border-warn/30 bg-warn-soft': tone === 'warn',
      'border-danger/30 bg-danger-soft': tone === 'danger',
    }, className)}>
      <Icon className={cx('mt-0.5 size-4 shrink-0', { 'text-info': tone === 'info', 'text-ok': tone === 'ok', 'text-warn': tone === 'warn', 'text-danger': tone === 'danger' })} aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold text-ink">{title}</div>}
        {children && <div className={cx('text-ink-2', title && 'mt-0.5')}>{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-start gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-muted">
      <Loader2 className={cx('size-4 animate-spin', className)} aria-hidden />
      {label && <span className="text-[13px]">{label}</span>}
    </span>
  );
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-16">
      <Spinner label={label} />
    </div>
  );
}

export function ErrorBlock({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <Callout tone="danger" title="Could not load this" actions={onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}>
      {message}
    </Callout>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-6 py-12 text-center">
      {icon && <div className="mb-3 text-muted [&>svg]:size-8">{icon}</div>}
      <div className="text-[15px] font-semibold">{title}</div>
      {children && <div className="mt-1.5 max-w-md text-[13.5px] text-muted">{children}</div>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse-soft rounded-md bg-surface-3', className)} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line-strong bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">{children}</kbd>;
}

/** One number with a label: dashboards and summaries. */
export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
      <div className="text-[12.5px] text-muted">{label}</div>
      <div className={cx('tabular mt-0.5 text-2xl font-semibold tracking-tight', tone === 'ok' && 'text-ok', tone === 'warn' && 'text-warn', tone === 'danger' && 'text-danger', tone === 'accent' && 'text-accent')}>{value}</div>
      {hint && <div className="mt-0.5 text-[12.5px] text-muted">{hint}</div>}
    </div>
  );
}

// ---- form controls -----------------------------------------------------------

const CONTROL =
  'rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted/70 transition-colors hover:border-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:bg-surface-2 disabled:text-muted';

/** Full width unless the caller sets a width of its own ("w-48", "flex-1", …). */
function controlWidth(className?: string): string {
  return /(^|\s)(w-|flex-1|grow)/.test(className ?? '') ? '' : 'w-full';
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(CONTROL, controlWidth(className), 'h-9', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 4, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={cx(CONTROL, controlWidth(className), 'py-2 leading-relaxed', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cx(CONTROL, controlWidth(className), 'h-9 pr-8', className)} {...rest}>
      {children}
    </select>
  );
});

export function Field({ label, help, error, children, required, className }: {
  label: ReactNode; help?: ReactNode; error?: ReactNode; children: ReactNode; required?: boolean; className?: string;
}) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-[13px] font-medium text-ink-2">
        {label}
        {required && <span className="ml-0.5 text-danger" aria-hidden>*</span>}
      </span>
      {children}
      {error ? <span className="mt-1 block text-[12.5px] text-danger">{error}</span> : help ? <span className="mt-1 block text-[12.5px] text-muted">{help}</span> : null}
    </label>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: {
  checked: boolean; onChange: (next: boolean) => void; label: ReactNode; description?: ReactNode; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-accent' : 'bg-line-strong')}
      >
        <span className={cx('absolute top-0.5 size-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      <label htmlFor={id} className="min-w-0 text-sm">
        <span className="font-medium">{label}</span>
        {description && <span className="mt-0.5 block text-[12.5px] text-muted">{description}</span>}
      </label>
    </div>
  );
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="size-4 rounded border-line-strong accent-[var(--accent)]" />
      <span>{label}</span>
    </label>
  );
}

/** A small set of mutually exclusive choices shown side by side. */
export function Segmented<T extends string>({ value, onChange, options, size = 'md' }: {
  value: T; onChange: (next: T) => void; options: Array<{ value: T; label: ReactNode; title?: string }>; size?: 'sm' | 'md';
}) {
  return (
    <div className="inline-flex rounded-lg border border-line-strong bg-surface-2 p-0.5" role="tablist">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={value === opt.value}
          title={opt.title}
          onClick={() => onChange(opt.value)}
          className={cx('rounded-md px-2.5 font-medium transition-colors', size === 'sm' ? 'h-6 text-[12.5px]' : 'h-7 text-[13px]', value === opt.value ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink')}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/** Underlined tabs for switching views inside a page. */
export function Tabs<T extends string>({ value, onChange, tabs, className }: {
  value: T; onChange: (next: T) => void; tabs: Array<{ value: T; label: ReactNode; count?: number }>; className?: string;
}) {
  return (
    <div className={cx('flex gap-1 overflow-x-auto border-b border-line', className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={cx('-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-[13.5px] font-medium transition-colors', value === tab.value ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink')}
        >
          {tab.label}
          {tab.count !== undefined && <span className="tabular rounded-full bg-surface-2 px-1.5 text-[11.5px] text-muted">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- tables ------------------------------------------------------------------

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto rounded-xl border border-line bg-surface shadow-card', className)}>
      <table className="w-full border-collapse text-[13.5px]">{children}</table>
    </div>
  );
}

export function Th({ children, className, align }: { children?: ReactNode; className?: string; align?: 'left' | 'right' | 'center' }) {
  return (
    <th className={cx('sticky top-0 border-b border-line bg-surface-2 px-3 py-2 text-[12px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap', align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left', className)}>
      {children}
    </th>
  );
}

export function Td({ children, className, align }: { children?: ReactNode; className?: string; align?: 'left' | 'right' | 'center' }) {
  return <td className={cx('border-b border-line px-3 py-2 align-top', align === 'right' && 'text-right', align === 'center' && 'text-center', className)}>{children}</td>;
}

// ---- dialogs -----------------------------------------------------------------

export function Dialog({ open, onClose, title, description, children, footer, size = 'md' }: {
  open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/45 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" className={cx('animate-in w-full rounded-2xl border border-line bg-surface shadow-pop outline-none', width)}>
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{title}</h2>
            {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
          </div>
          <IconButton label="Close" onClick={onClose}><X className="size-4" /></IconButton>
        </div>
        {children && <div className="px-5 py-4">{children}</div>}
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = 'Confirm', danger, loading }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: ReactNode; children?: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      {children && <div className="text-[13.5px] text-ink-2">{children}</div>}
    </Dialog>
  );
}

// ---- small pieces ------------------------------------------------------------

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx('text-accent underline-offset-2 hover:underline', className)}>
      {children}
    </a>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cx('rounded bg-surface-2 px-1 py-0.5 font-mono text-[12.5px]', className)}>{children}</code>;
}

/** A labelled value row for detail panels. */
export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-3 border-b border-line py-2 text-[13.5px] last:border-b-0">
      <div className="text-muted">{label}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
