// What past scans saw: history, run trends, board health and discovery.
// Running and scheduling scans is done in the main career-ops web UI.
import { lazy, Suspense } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { Callout, LinkButton, LoadingBlock, Page, PageHeader, Tabs } from '../components/ui.tsx';

const Results = lazy(() => import('./scan/results.tsx'));
const Runs = lazy(() => import('./scan/runs.tsx'));
const Health = lazy(() => import('./scan/health.tsx'));
const Discover = lazy(() => import('./scan/discover.tsx'));

type TabId = 'results' | 'runs' | 'health' | 'discover';
const TABS: Array<{ value: TabId; label: string }> = [
  { value: 'results', label: 'Results' },
  { value: 'runs', label: 'Runs' },
  { value: 'health', label: 'Companies health' },
  { value: 'discover', label: 'Discover' },
];

export default function ScanPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const segment = location.pathname.replace(/^\/scan\/?/, '').split('/')[0];
  const active: TabId = TABS.find((t) => t.value === segment)?.value ?? 'results';

  return (
    <Page width="wide">
      <PageHeader
        title="Scan history"
        description="Everything past scans looked at, why postings were skipped, and which company boards are failing."
        actions={<LinkButton to="/settings/portals">Scanner configuration</LinkButton>}
      />
      <Tabs className="mb-5" value={active} onChange={(tab) => navigate(`/scan/${tab}`)} tabs={TABS} />
      <Suspense fallback={<LoadingBlock />}>
        <Routes>
          <Route index element={<Results />} />
          <Route path="results/*" element={<Results />} />
          <Route path="runs/*" element={<Runs />} />
          <Route path="health/*" element={<Health />} />
          <Route path="discover/*" element={<Discover />} />
          <Route path="*" element={<Callout tone="info" title="Nothing here">That page does not exist. Pick a tab above.</Callout>} />
        </Routes>
      </Suspense>
    </Page>
  );
}
