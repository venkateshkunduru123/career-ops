// The numbers row on Today: what is waiting in the inbox and where the
// applications stand, from one small request that tolerates missing files.
import { Link } from 'react-router';
import { Skeleton, Stat } from '../components/ui.tsx';
import { formatDate, plural } from '../lib/format.ts';
import { useTrackSummary } from './track/api.ts';

function Tile({ to, label, value, hint, tone }: { to: string; label: string; value: number; hint: string; tone?: 'accent' | 'ok' }) {
  return (
    <Link to={to} className="block rounded-xl transition-shadow hover:ring-2 hover:ring-accent/30 focus-visible:ring-2 focus-visible:ring-accent/40">
      <Stat label={label} value={value} hint={hint} tone={value > 0 ? tone : undefined} />
    </Link>
  );
}

export function TodaySummary() {
  const summary = useTrackSummary();
  if (summary.isLoading) {
    return (
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-hidden>
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[84px] rounded-xl" />)}
      </div>
    );
  }
  // The dashboard works without these numbers; a failure here is not worth a warning on the first screen.
  if (!summary.data) return null;
  const s = summary.data;
  const brandNew = s.total === 0 && s.inbox.pending === 0 && s.pendingAdditions === 0;

  const attention: Array<{ key: string; to: string; text: string; detail: string }> = [];
  if (s.pendingAdditions > 0) {
    attention.push({ key: 'merge', to: '/applications', text: `${plural(s.pendingAdditions, 'evaluated role')} not in your applications yet`, detail: 'Merge them on the Applications page' });
  }
  for (const c of s.overdue.slice(0, 2)) {
    attention.push({ key: `o${c.num}`, to: `/applications/${c.num}`, text: `${c.company} — ${c.role}`, detail: `Closing date passed on ${formatDate(c.closes)}` });
  }
  for (const c of s.closingSoon.slice(0, 4)) {
    attention.push({ key: `c${c.num}`, to: `/applications/${c.num}`, text: `${c.company} — ${c.role}`, detail: c.daysLeft <= 0 ? 'Closes today' : c.daysLeft === 1 ? 'Closes tomorrow' : `Closes in ${c.daysLeft} days (${formatDate(c.closes)})` });
  }
  if (s.inbox.errors > 0) {
    attention.push({ key: 'errors', to: '/inbox', text: `${plural(s.inbox.errors, 'inbox posting')} could not be read`, detail: 'Paste the job text or try again' });
  }

  return (
    <div className="mb-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile to="/inbox" label="Waiting in the inbox" value={s.inbox.pending} hint={s.inbox.pending ? 'Postings to evaluate or skip' : 'Nothing waiting'} tone="accent" />
        <Tile to="/applications" label="Awaiting your decision" value={s.evaluated} hint={s.evaluated ? 'Evaluated, not applied yet' : 'No evaluated roles waiting'} tone="accent" />
        <Tile to="/applications" label="In progress" value={s.active} hint={s.active ? 'Applied, in contact or interviewing' : 'No open applications'} />
        <Tile to="/applications" label="Offers" value={s.offers} hint={s.offers ? 'Review and decide' : 'None yet'} tone="ok" />
      </div>
      {brandNew && (
        <p className="mt-2 text-[13px] text-muted">These fill in as you go: evaluate your first posting above, or let the scanner find some.</p>
      )}
      {attention.length > 0 && (
        <div className="mt-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
          <div className="mb-1 text-[13px] font-semibold">Needs attention</div>
          <ul className="divide-y divide-line">
            {attention.map((a) => (
              <li key={a.key}>
                <Link to={a.to} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5 text-[13.5px] hover:text-accent">
                  <span className="min-w-0 truncate font-medium">{a.text}</span>
                  <span className="text-[12.5px] text-muted">{a.detail}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
