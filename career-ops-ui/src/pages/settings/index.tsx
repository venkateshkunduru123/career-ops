// Settings: every configuration file career-ops reads, plus this app's own settings.
import { CheckCircle2, CircleDashed, TriangleAlert } from 'lucide-react';
import { lazy } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router';
import type { FileState } from '../../../shared/types.ts';
import { Badge, Callout, Card, cx, ErrorBlock, LoadingBlock, PageHeader } from '../../components/ui.tsx';
import { timeAgo } from '../../lib/format.ts';
import { useDoctor, useFilesIndex, useSystemStatus } from '../../lib/queries.ts';

const ProfileSettings = lazy(() => import('./profile.tsx'));
const PortalsSettings = lazy(() => import('./portals.tsx'));
const PluginsSettings = lazy(() => import('./plugins.tsx'));
const EnvironmentSettings = lazy(() => import('./environment.tsx'));
const SystemSettings = lazy(() => import('./system.tsx'));
const FileSettings = lazy(() => import('./file.tsx'));

type Entry = { to: string; label: string; fileId?: string };
const SECTIONS: Array<{ label: string; items: Entry[] }> = [
  { label: '', items: [{ to: '/settings', label: 'Overview' }] },
  {
    label: 'About you',
    items: [
      { to: '/settings/profile', label: 'Profile', fileId: 'profile' },
      { to: '/documents/cv', label: 'CV', fileId: 'cv' },
      { to: '/settings/file/article-digest', label: 'Proof points', fileId: 'article-digest' },
      { to: '/settings/file/cv-facts', label: 'CV fact rules', fileId: 'cv-facts' },
    ],
  },
  {
    label: 'Targeting',
    items: [
      { to: '/settings/file/targeting', label: 'Targeting & narrative', fileId: 'targeting' },
      { to: '/settings/file/brief', label: 'Triage brief', fileId: 'brief' },
      { to: '/settings/file/custom', label: 'House rules', fileId: 'custom' },
      { to: '/settings/file/voice', label: 'Writing voice', fileId: 'voice' },
      { to: '/settings/file/blacklist', label: 'Do-not-apply list', fileId: 'blacklist' },
    ],
  },
  { label: 'Scanner', items: [{ to: '/settings/portals', label: 'Scanner configuration', fileId: 'portals' }] },
  {
    label: 'Integrations',
    items: [
      { to: '/settings/plugins', label: 'Plugins', fileId: 'plugins' },
      { to: '/settings/environment', label: 'Secrets & environment', fileId: 'env' },
      { to: '/settings/file/privacy', label: 'Privacy guard', fileId: 'privacy' },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/settings/system', label: 'System & updates' },
      { to: '/settings/file/benchmarks', label: 'Market benchmarks', fileId: 'benchmarks' },
      { to: '/settings/file/local-paths', label: 'Fork-local paths', fileId: 'local-paths' },
    ],
  },
];

function SettingsNav() {
  const files = useFilesIndex();
  const doctor = useDoctor();
  const flagged = new Set((doctor.data?.unpersonalized ?? []).map((u) => u.path));
  const missing = new Set(doctor.data?.missing ?? []);
  const state = (fileId?: string): 'ok' | 'missing' | 'warn' | null => {
    if (!fileId) return null;
    const f = files.data?.find((x) => x.id === fileId);
    if (!f) return null;
    if (flagged.has(f.path)) return 'warn';
    if (!f.exists) return missing.has(f.path) || !f.optional ? 'warn' : 'missing';
    return 'ok';
  };
  return (
    <aside className="no-print w-[230px] shrink-0 border-r border-line bg-surface">
      <div className="sticky top-0 max-h-screen overflow-y-auto p-3">
        {SECTIONS.map((section, si) => (
          <div key={si} className="mb-3">
            {section.label && <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{section.label}</div>}
            {section.items.map((item) => {
              const s = state(item.fileId);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/settings'}
                  className={({ isActive }) => cx('mb-0.5 flex h-8 items-center gap-2 rounded-lg px-2 text-[13.5px]', isActive ? 'bg-accent-soft font-medium text-accent-soft-ink' : 'text-ink-2 hover:bg-surface-2')}
                >
                  <span className="flex-1 truncate">{item.label}</span>
                  {s === 'warn' && <TriangleAlert className="size-3.5 text-warn" aria-label="Needs attention" />}
                  {s === 'missing' && <CircleDashed className="size-3.5 text-muted" aria-label="Not set up" />}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>
    </aside>
  );
}

function FileCard({ file, flagged }: { file: FileState; flagged?: string }) {
  const to = file.editorRoute ?? `/settings/file/${file.id}`;
  return (
    <Link to={to} className="group flex items-start gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-card transition-colors hover:border-accent">
      <div className="mt-0.5">
        {flagged ? <TriangleAlert className="size-5 text-warn" /> : file.exists ? <CheckCircle2 className="size-5 text-ok" /> : <CircleDashed className="size-5 text-muted" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-semibold group-hover:text-accent">{file.title}</span>
          {!file.exists && <Badge tone={file.optional ? 'neutral' : 'warn'}>{file.optional ? 'Optional, not set up' : 'Missing'}</Badge>}
          {flagged && <Badge tone="warn">Still the template</Badge>}
        </div>
        <p className="mt-0.5 text-[13px] leading-snug text-muted">{flagged ?? file.description}</p>
        <div className="mt-1 text-[12px] text-muted">
          <span className="font-mono">{file.path}</span>
          {file.exists && <> · changed {timeAgo(file.mtime)}</>}
        </div>
      </div>
    </Link>
  );
}

const GROUPS: Array<{ id: FileState['group']; label: string; blurb: string }> = [
  { id: 'profile', label: 'About you', blurb: 'The facts every evaluation and document is built from.' },
  { id: 'targeting', label: 'Targeting', blurb: 'What you want, and the rules the assistant must follow.' },
  { id: 'voice', label: 'Voice', blurb: 'How things written in your name should sound.' },
  { id: 'scanner', label: 'Scanner', blurb: 'Which companies and titles the scanner looks for.' },
  { id: 'system', label: 'Integrations & system', blurb: 'Plugins, secrets and advanced switches.' },
];

function Overview() {
  const files = useFilesIndex();
  const doctor = useDoctor();
  const status = useSystemStatus();
  const flagged = new Map((doctor.data?.unpersonalized ?? []).map((u) => [u.path, u.impact] as const));
  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-6">
      <PageHeader title="Settings" description="Everything career-ops reads to know who you are and what you want. Each file has an editor here; nothing needs a text editor." />
      {doctor.data && (doctor.data.onboardingNeeded || doctor.data.unpersonalized.length > 0) && (
        <Callout tone="warn" className="mb-5" title={doctor.data.missing.length > 0 ? 'Setup is not finished' : 'Some files still hold template content'}>
          {doctor.data.missing.length > 0 && <div>Missing: {doctor.data.missing.join(', ')}.</div>}
          {doctor.data.unpersonalized.map((u) => (
            <div key={u.path}><span className="font-mono text-[12.5px]">{u.path}</span>: {u.impact}.</div>
          ))}
        </Callout>
      )}
      {doctor.data && !doctor.data.onboardingNeeded && doctor.data.unpersonalized.length === 0 && (
        <Callout tone="ok" className="mb-5" title="Setup is complete">Your CV, profile, targeting and scanner configuration are all in place.</Callout>
      )}
      {doctor.error && !status.data?.codeRootProblem && <ErrorBlock error={doctor.error} onRetry={() => void doctor.refetch()} />}
      {files.isLoading && <LoadingBlock />}
      {GROUPS.map((group) => {
        const list = (files.data ?? []).filter((f) => f.group === group.id);
        if (!list.length) return null;
        return (
          <section key={group.id} className="mb-6">
            <h2 className="text-[15px] font-semibold">{group.label}</h2>
            <p className="mb-2.5 text-[13px] text-muted">{group.blurb}</p>
            <div className="grid gap-2.5 md:grid-cols-2">
              {list.map((f) => <FileCard key={f.id} file={f} flagged={flagged.get(f.path)} />)}
            </div>
          </section>
        );
      })}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[14px] font-semibold">System & updates</div>
            <p className="text-[13px] text-muted">Where career-ops lives, which AI command is used, health checks and updates.</p>
          </div>
          <Link to="/settings/system" className="text-[13.5px] font-medium text-accent hover:underline">Open</Link>
        </div>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="flex min-h-full">
      <SettingsNav />
      <div className="min-w-0 flex-1">
        <Routes>
          <Route index element={<Overview />} />
          <Route path="profile/*" element={<div className="mx-auto w-full max-w-5xl px-6 py-6"><ProfileSettings /></div>} />
          <Route path="portals/*" element={<div className="mx-auto w-full max-w-6xl px-6 py-6"><PortalsSettings /></div>} />
          <Route path="plugins/*" element={<div className="mx-auto w-full max-w-5xl px-6 py-6"><PluginsSettings /></div>} />
          <Route path="environment" element={<div className="mx-auto w-full max-w-4xl px-6 py-6"><EnvironmentSettings /></div>} />
          <Route path="system" element={<div className="mx-auto w-full max-w-4xl px-6 py-6"><SystemSettings /></div>} />
          <Route path="file/:id" element={<div className="mx-auto w-full max-w-[1400px] px-6 py-6"><FileSettings /></div>} />
        </Routes>
      </div>
    </div>
  );
}
