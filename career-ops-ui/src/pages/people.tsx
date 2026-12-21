// Shared layout for the Interviews and Outreach pages: tabs of workflows,
// tools and the data files behind them.
import { useState } from 'react';
import { ModeButton } from '../components/agent.tsx';
import { FileEditor } from '../components/file-editor.tsx';
import { ToolPanel } from '../components/tool-form.tsx';
import { Card, CardHeader, LinkButton, Page, PageHeader, Tabs } from '../components/ui.tsx';

export type PeopleTab = {
  value: string;
  label: string;
  modes?: Array<[id: string, label: string]>;
  tools?: string[];
  files?: Array<{ path: string; title: string; fileId?: string; hint: string }>;
  folders?: Array<[dir: string, label: string]>;
};

export function PeoplePage({ title, description, tabs }: { title: string; description: string; tabs: PeopleTab[] }) {
  const [value, setValue] = useState(tabs[0].value);
  const tab = tabs.find((t) => t.value === value) ?? tabs[0];
  return (
    <Page>
      <PageHeader title={title} description={description} />
      <Tabs className="mb-4" value={tab.value} onChange={setValue} tabs={tabs.map((t) => ({ value: t.value, label: t.label }))} />
      {(tab.modes || tab.folders) && (
        <Card className="mb-4">
          <CardHeader title="Start" />
          <div className="flex flex-wrap gap-2">
            {tab.modes?.map(([id, label]) => <ModeButton key={id} modeId={id}>{label}</ModeButton>)}
            {tab.folders?.map(([dir, label]) => <LinkButton key={dir} to={`/files?dir=${encodeURIComponent(dir)}`}>{label}</LinkButton>)}
          </div>
        </Card>
      )}
      {tab.tools && <div className="mb-4 space-y-3">{tab.tools.map((id) => <ToolPanel key={id} id={id} />)}</div>}
      {tab.files?.map((f) => (
        <Card key={f.path} className="mb-4">
          <CardHeader title={f.title} description={f.hint} />
          <FileEditor path={f.path} fileId={f.fileId} height="420px" />
        </Card>
      ))}
    </Page>
  );
}
