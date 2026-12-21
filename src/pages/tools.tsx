// Tools: every career-ops script as a form. The catalogue is the safety net
// that makes each script reachable even where no purpose-built page exists.
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Route, Routes, useParams } from 'react-router';
import type { ToolGroup } from '../../shared/types.ts';
import { ToolBadges, ToolRunner } from '../components/tool-form.tsx';
import { Callout, Card, cx, EmptyState, ErrorBlock, Input, LoadingBlock, Mono, Page, PageHeader } from '../components/ui.tsx';
import { useTools, type ToolInfo, type ToolValues } from '../lib/queries.ts';

const GROUP_LABEL: Record<ToolGroup, string> = {
  setup: 'Setup & health',
  scan: 'Scanning & discovery',
  pipeline: 'Inbox',
  tracker: 'Tracker',
  analytics: 'Analytics',
  cv: 'CV & documents',
  network: 'Contacts & outreach',
  interview: 'Interviews',
  system: 'System',
};
const GROUP_ORDER: ToolGroup[] = ['setup', 'scan', 'pipeline', 'tracker', 'cv', 'interview', 'network', 'analytics', 'system'];

function Catalogue() {
  const tools = useTools();
  const [filter, setFilter] = useState('');
  const [only, setOnly] = useState<'all' | 'read' | 'write'>('all');
  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = (tools.data ?? []).filter((t) => {
      if (only === 'read' && t.writes) return false;
      if (only === 'write' && !t.writes) return false;
      return !q || `${t.title} ${t.id} ${t.script} ${t.description}`.toLowerCase().includes(q);
    });
    return GROUP_ORDER.map((g) => [g, list.filter((t) => t.group === g)] as const).filter(([, l]) => l.length > 0);
  }, [tools.data, filter, only]);

  return (
    <Page>
      <PageHeader title="Tools" description="Every career-ops script, with a form for its options. These run instantly and use no AI. Tools that change files say so and ask first." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-72">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter tools" className="pl-8" autoFocus />
        </div>
        <div className="flex gap-1 text-[13px]">
          {(['all', 'read', 'write'] as const).map((v) => (
            <button key={v} type="button" onClick={() => setOnly(v)} className={cx('rounded-lg px-2.5 py-1 font-medium', only === v ? 'bg-accent-soft text-accent-soft-ink' : 'text-muted hover:bg-surface-2')}>
              {v === 'all' ? 'All' : v === 'read' ? 'Read-only' : 'Change files'}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[13px] text-muted">{tools.data?.length ?? 0} tools</span>
      </div>
      {tools.isLoading && <LoadingBlock />}
      {tools.error && <ErrorBlock error={tools.error} onRetry={() => void tools.refetch()} />}
      {groups.map(([group, list]) => (
        <section key={group} className="mb-6">
          <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted">{GROUP_LABEL[group]}</h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((t) => (
              <Link key={t.id} to={`/tools/${t.id}`} className={cx('group rounded-xl border border-line bg-surface p-3.5 shadow-card transition-colors hover:border-accent', !t.available && 'opacity-50')}>
                <div className="text-[14px] font-semibold group-hover:text-accent">{t.title}</div>
                <p className="mt-1 line-clamp-3 text-[13px] leading-snug text-muted">{t.description}</p>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <ToolBadges tool={t} />
                  <span className="truncate font-mono text-[11.5px] text-muted">{t.script}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {!tools.isLoading && groups.length === 0 && <EmptyState title="No tool matches">Try a different word.</EmptyState>}
    </Page>
  );
}

function ToolPage() {
  const { id = '' } = useParams();
  const tools = useTools();
  const tool: ToolInfo | undefined = tools.data?.find((t) => t.id === id);
  // Values can be pre-filled through the address, e.g. /tools/company-history?company=Acme
  const preset = useMemo<ToolValues>(() => Object.fromEntries(new URLSearchParams(window.location.search).entries()), []);
  if (tools.isLoading) return <LoadingBlock />;
  if (!tool) {
    return (
      <Page width="narrow">
        <Callout tone="danger" title="Unknown tool">There is no tool called "{id}". <Link className="text-accent hover:underline" to="/tools">See all tools</Link>.</Callout>
      </Page>
    );
  }
  return (
    <Page width="default">
      <PageHeader title={tool.title} description={tool.description} back={{ to: '/tools', label: 'All tools' }} />
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
        <ToolBadges tool={tool} />
        <span>Runs</span>
        <Mono>node {tool.script}{tool.baseArgs?.length ? ` ${tool.baseArgs.join(' ')}` : ''}</Mono>
      </div>
      {tool.writes && tool.writesWhat && <Callout tone="warn" className="mb-4">Changes: {tool.writesWhat}</Callout>}
      {tool.docs && <p className="mb-4 max-w-3xl text-[13.5px] text-ink-2">{tool.docs}</p>}
      <Card><ToolRunner key={tool.id} tool={tool} preset={preset} /></Card>
    </Page>
  );
}

export default function ToolsPage() {
  return (
    <Routes>
      <Route index element={<Catalogue />} />
      <Route path=":id" element={<ToolPage />} />
    </Routes>
  );
}
