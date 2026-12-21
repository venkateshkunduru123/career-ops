// Analyses the main web UI does not have: pay, timing and weekly review.
import { Route, Routes, useNavigate, useParams } from 'react-router';
import { RefreshCw } from 'lucide-react';
import { ModeButton } from '../components/agent.tsx';
import { DataView } from '../components/data-view.tsx';
import { ToolPanel } from '../components/tool-form.tsx';
import { Button, Callout, Card, CardHeader, ErrorBlock, LoadingBlock, Page, PageHeader, Tabs } from '../components/ui.tsx';
import { useToolResult } from '../lib/queries.ts';

function Report({ id, title }: { id: string; title: string }) {
  const q = useToolResult(id);
  return (
    <Card className="mb-4">
      <CardHeader title={title} actions={<Button size="sm" icon={<RefreshCw className="size-4" />} loading={q.isFetching} onClick={() => void q.refetch()}>Refresh</Button>} />
      {q.isLoading && <LoadingBlock />}
      {q.error && <ErrorBlock error={q.error} />}
      {q.data && (q.data.data !== undefined ? <DataView data={q.data.data} /> : (
        <Callout tone="info"><span className="whitespace-pre-wrap">{(q.data.stdout || q.data.stderr).trim() || 'Nothing to show yet. Results appear once you have applications.'}</span></Callout>
      ))}
    </Card>
  );
}

const TABS = [
  { value: 'pay', label: 'Pay', reports: [['salary-gap', 'Desired, advertised and actual pay']], tools: ['all-in-comp', 'negotiation-roi', 'salary-relocation'] },
  { value: 'timing', label: 'Timing', reports: [['closing-soon', 'Closing soon'], ['reeval-candidates', 'Worth re-evaluating']], tools: ['process-quality', 'story-provenance'] },
  { value: 'review', label: 'Review', reports: [['weekly-digest', 'This week']], tools: ['calibrate'] },
] as const;

function Tab() {
  const { tab = 'pay' } = useParams();
  const navigate = useNavigate();
  const current = TABS.find((t) => t.value === tab) ?? TABS[0];
  return (
    <Page>
      <PageHeader title="Insights" description="These read your files and use no AI." actions={<ModeButton modeId="calibrate">Check my scoring</ModeButton>} />
      <Tabs className="mb-4" value={current.value} onChange={(v) => navigate(`/insights/${v}`)} tabs={TABS.map((t) => ({ value: t.value, label: t.label }))} />
      {current.reports.map(([id, title]) => <Report key={id} id={id} title={title} />)}
      <div className="space-y-3">{current.tools.map((id) => <ToolPanel key={id} id={id} />)}</div>
    </Page>
  );
}

export default function InsightsPage() {
  return (
    <Routes>
      <Route index element={<Tab />} />
      <Route path=":tab" element={<Tab />} />
    </Routes>
  );
}
