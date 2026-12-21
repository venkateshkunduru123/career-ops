// Scanner: find new job postings. Tabs under /scan.
import { lazy, Suspense } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { Callout, LinkButton, LoadingBlock, Page, PageHeader, Tabs } from '../components/ui.tsx';
import { ScanNow } from './scan/scan-now.tsx';
import { useOverview } from './scan/shared.ts';

const Results = lazy(() => import('./scan/results.tsx'));
const Runs = lazy(() => import('./scan/runs.tsx'));
const Health = lazy(() => import('./scan/health.tsx'));
const Discover = lazy(() => import('./scan/discover.tsx'));
const SchedulePage = lazy(() => import('./scan/schedule.tsx'));

type TabId = 'scan' | 'results' | 'runs' | 'health' | 'discover' | 'schedule';
const TABS: Array<{ value: TabId; label: string }> = [
  { value: 'scan', label: 'Scan' },
  { value: 'results', label: 'Results' },
  { value: 'runs', label: 'Runs' },
  { value: 'health', label: 'Companies health' },
  { value: 'discover', label: 'Discover' },
  { value: 'schedule', label: 'Schedule' },
];

export default function ScanPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const overview = useOverview();
  const segment = location.pathname.replace(/^\/scan\/?/, '').split('/')[0];
  const active: TabId = (TABS.find((t) => t.value === segment)?.value ?? 'scan') as TabId;

  return (
    <Page width="wide">
      <PageHeader
        title="Scanner"
        description="Looks through the job boards of the companies you follow and puts new postings that match your filters into your inbox."
        actions={<LinkButton to="/settings/portals">Scanner configuration</LinkButton>}
      />
      {overview.data && !overview.data.portals.exists && (
        <Callout tone="warn" className="mb-4" title="The scanner is not set up yet" actions={<LinkButton size="sm" variant="primary" to="/settings/portals">Set it up</LinkButton>}>
          There is no scanner configuration (portals.yml) yet, so there is nothing to scan. Setting it up takes a minute: it comes with a list of companies you can trim.
        </Callout>
      )}
      {overview.data?.portals.error && (
        <Callout tone="danger" className="mb-4" title="The scanner configuration cannot be read" actions={<LinkButton size="sm" to="/settings/portals">Open it</LinkButton>}>
          {overview.data.portals.error}
        </Callout>
      )}
      <Tabs className="mb-5" value={active} onChange={(tab) => navigate(tab === 'scan' ? '/scan' : `/scan/${tab}`)} tabs={TABS} />
      <Suspense fallback={<LoadingBlock />}>
        <Routes>
          <Route index element={<ScanNow />} />
          <Route path="results/*" element={<Results />} />
          <Route path="runs/*" element={<Runs />} />
          <Route path="health/*" element={<Health />} />
          <Route path="discover/*" element={<Discover />} />
          <Route path="schedule/*" element={<SchedulePage />} />
          <Route path="*" element={<Callout tone="info" title="Nothing here">That scanner page does not exist. Pick a tab above.</Callout>} />
        </Routes>
      </Suspense>
    </Page>
  );
}
