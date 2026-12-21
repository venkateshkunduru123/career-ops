// Insights: career-ops' analysis scripts, run on demand and shown as data.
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
  { value: 'overview', label: 'Overview', reports: [['stats', 'Pipeline numbers']], tools: ['weekly-digest'], mode: null },
  { value: 'funnel', label: 'Funnel & patterns', reports: [['funnel-velocity', 'Funnel and pace'], ['analyze-patterns', 'Patterns']], tools: ['calibrate'], mode: ['patterns', 'Explain my patterns'] },
  { value: 'pay', label: 'Pay', reports: [['salary-gap', 'Desired, advertised and actual pay']], tools: ['all-in-comp', 'negotiation-roi', 'salary-relocation'], mode: null },
  { value: 'skills', label: 'Skills', reports: [['upskill', 'Skill gaps across your evaluations']], tools: ['upskill-url', 'upskill-jd'], mode: ['upskill', 'Build a learning plan'] },
  { value: 'timing', label: 'Timing', reports: [['closing-soon', 'Closing soon'], ['reeval-candidates', 'Worth re-evaluating'], ['rejection-latency', 'Gone quiet']], tools: ['process-quality', 'story-provenance'], mode: ['calibrate', 'Check my scoring'] },
] as const;

function Tab() {
  const { tab = 'overview' } = useParams();
  const navigate = useNavigate();
  const current = TABS.find((t) => t.value === tab) ?? TABS[0];
  return (
    <Page>
      <PageHeader title="Insights" description="What your search so far says. These read your files and use no AI." actions={current.mode ? <ModeButton modeId={current.mode[0]}>{current.mode[1]}</ModeButton> : undefined} />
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
