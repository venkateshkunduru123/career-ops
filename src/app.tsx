// App shell: sidebar, command palette, and the route table.
import { Loader2, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun, TriangleAlert } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router';
import { CommandPalette } from './components/command-palette.tsx';
import { Badge, Callout, cx, Kbd, LoadingBlock, Page } from './components/ui.tsx';
import { useDoctor, useJobs, useSystemStatus } from './lib/queries.ts';
import { useTheme, type ThemeChoice } from './lib/theme.ts';
import { NAV } from './nav.ts';

const Today = lazy(() => import('./pages/today.tsx'));
const InboxPage = lazy(() => import('./pages/inbox.tsx'));
const ScanPage = lazy(() => import('./pages/scan.tsx'));
const ApplicationsPage = lazy(() => import('./pages/applications.tsx'));
const ReportsPage = lazy(() => import('./pages/reports.tsx'));
const DocumentsPage = lazy(() => import('./pages/documents.tsx'));
const InterviewPage = lazy(() => import('./pages/interview.tsx'));
const NetworkPage = lazy(() => import('./pages/network.tsx'));
const InsightsPage = lazy(() => import('./pages/insights.tsx'));
const AssistantPage = lazy(() => import('./pages/assistant.tsx'));
const ToolsPage = lazy(() => import('./pages/tools.tsx'));
const ActivityPage = lazy(() => import('./pages/activity.tsx'));
const SettingsPage = lazy(() => import('./pages/settings/index.tsx'));
const FilesPage = lazy(() => import('./pages/files.tsx'));

const THEME_NEXT: Record<ThemeChoice, ThemeChoice> = { system: 'light', light: 'dark', dark: 'system' };
const THEME_LABEL: Record<ThemeChoice, string> = { system: 'Theme: match system', light: 'Theme: light', dark: 'Theme: dark' };

function Sidebar({ collapsed, onToggle, onSearch }: { collapsed: boolean; onToggle: () => void; onSearch: () => void }) {
  const status = useSystemStatus();
  const doctor = useDoctor(!status.data?.codeRootProblem && Boolean(status.data));
  const jobs = useJobs({ refetchMs: 3000 });
  const theme = useTheme();
  const running = (jobs.data ?? []).filter((j) => j.status === 'running' || j.status === 'queued').length;
  const needsSetup = Boolean(status.data?.codeRootProblem) || Boolean(doctor.data?.onboardingNeeded) || (doctor.data?.unpersonalized?.length ?? 0) > 0;
  const ThemeIcon = theme.choice === 'system' ? Monitor : theme.choice === 'light' ? Sun : Moon;

  return (
    <aside className={cx('no-print flex h-full shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150', collapsed ? 'w-[60px]' : 'w-[232px]')}>
      <div className={cx('flex h-14 items-center gap-2 border-b border-line', collapsed ? 'justify-center px-2' : 'px-4')}>
        <Link to="/" className="flex items-center gap-2.5" title="Career Ops">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-ink">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 17l5-9 4 6 2.5-3.5L20 17" />
            </svg>
          </span>
          {!collapsed && <span className="text-[15px] font-semibold tracking-tight">Career Ops</span>}
        </Link>
      </div>

      <div className={cx('pt-3', collapsed ? 'px-2' : 'px-3')}>
        <button
          type="button"
          onClick={onSearch}
          title="Search (Ctrl+K)"
          className={cx('flex h-9 w-full items-center gap-2 rounded-lg border border-line-strong bg-surface-2 text-[13px] text-muted hover:text-ink', collapsed ? 'justify-center' : 'px-2.5')}
        >
          <Search className="size-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Search or run…</span>
              <Kbd>Ctrl K</Kbd>
            </>
          )}
        </button>
      </div>

      <nav className={cx('min-h-0 flex-1 overflow-y-auto py-3', collapsed ? 'px-2' : 'px-3')}>
        {NAV.map((group, gi) => (
          <div key={gi} className="mb-2.5">
            {group.label && !collapsed && <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{group.label}</div>}
            {group.label && collapsed && <div className="mx-2 mb-2 border-t border-line" />}
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cx('mb-0.5 flex h-[34px] items-center gap-2.5 rounded-lg text-[13.5px] font-medium transition-colors', collapsed ? 'justify-center' : 'px-2.5',
                    isActive ? 'bg-accent-soft text-accent-soft-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')
                }
              >
                <item.icon className="size-[18px] shrink-0" aria-hidden />
                {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                {!collapsed && item.to === '/activity' && running > 0 && (
                  <span className="flex items-center gap-1 rounded-full bg-info-soft px-1.5 text-[11.5px] text-info"><Loader2 className="size-3 animate-spin" />{running}</span>
                )}
                {!collapsed && item.to === '/settings' && needsSetup && <TriangleAlert className="size-4 text-warn" aria-label="Needs attention" />}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className={cx('border-t border-line py-2', collapsed ? 'px-2' : 'px-3')}>
        {!collapsed && status.data?.sandbox && <Badge tone="violet" className="mb-2 w-full justify-center" title="This run uses sample data in .sandbox, not your real career-ops files.">Sandbox data</Badge>}
        <div className={cx('flex items-center', collapsed ? 'flex-col gap-1' : 'justify-between')}>
          <button type="button" title={THEME_LABEL[theme.choice]} aria-label={THEME_LABEL[theme.choice]} onClick={() => theme.setChoice(THEME_NEXT[theme.choice])} className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink">
            <ThemeIcon className="size-4" />
          </button>
          {!collapsed && <span className="text-[11.5px] text-muted">{status.data?.careerOpsVersion ? `career-ops ${status.data.careerOpsVersion}` : ''}</span>}
          <button type="button" title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={onToggle} className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink">
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>
      </div>
    </aside>
  );
}

function CheckoutProblem() {
  const status = useSystemStatus();
  const location = useLocation();
  if (!status.data?.codeRootProblem || location.pathname.startsWith('/settings')) return null;
  return (
    <div className="px-6 pt-4">
      <Callout tone="danger" title="career-ops was not found" actions={<Link className="font-medium text-accent hover:underline" to="/settings/system">Open Settings</Link>}>
        {status.data.codeRootProblem}. Point this app at your career-ops folder.
      </Callout>
    </div>
  );
}

function NotFound() {
  return (
    <Page width="narrow">
      <Callout tone="info" title="Nothing here">That page does not exist. <Link className="text-accent hover:underline" to="/">Go to Today</Link>.</Callout>
    </Page>
  );
}

export function App() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('career-ops-ui:sidebar') === 'collapsed');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => setPaletteOpen(false), [location.pathname]);

  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem('career-ops-ui:sidebar', c ? 'open' : 'collapsed');
      return !c;
    });
  };

  return (
    <div className="flex h-full">
      <Sidebar collapsed={collapsed} onToggle={toggle} onSearch={() => setPaletteOpen(true)} />
      <main className="min-w-0 flex-1 overflow-y-auto">
        <CheckoutProblem />
        <Suspense fallback={<LoadingBlock />}>
          <Routes>
            <Route path="/" element={<Today />} />
            <Route path="/inbox/*" element={<InboxPage />} />
            <Route path="/scan/*" element={<ScanPage />} />
            <Route path="/applications/*" element={<ApplicationsPage />} />
            <Route path="/reports/*" element={<ReportsPage />} />
            <Route path="/documents/*" element={<DocumentsPage />} />
            <Route path="/interview/*" element={<InterviewPage />} />
            <Route path="/network/*" element={<NetworkPage />} />
            <Route path="/insights/*" element={<InsightsPage />} />
            <Route path="/assistant/*" element={<AssistantPage />} />
            <Route path="/tools/*" element={<ToolsPage />} />
            <Route path="/activity/*" element={<ActivityPage />} />
            <Route path="/settings/*" element={<SettingsPage />} />
            <Route path="/files/*" element={<FilesPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
