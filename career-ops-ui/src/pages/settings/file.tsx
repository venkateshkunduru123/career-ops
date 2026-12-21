// Editor for one named configuration file, with its template alongside for reference.
import { BookOpen } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CodeEditor } from '../../components/code-editor.tsx';
import { FileEditor } from '../../components/file-editor.tsx';
import { Button, Callout, Dialog, LoadingBlock, PageHeader } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { useDoctor, useFilesIndex } from '../../lib/queries.ts';
import type { FileFormat } from '../../../shared/types.ts';

export function TemplateDialog({ open, onClose, template }: { open: boolean; onClose: () => void; template: string }) {
  const ref = useQuery({
    queryKey: ['ref', template],
    queryFn: () => api.get<{ content: string; format: FileFormat }>('/ref/read', { path: template }),
    enabled: open,
    staleTime: Infinity,
  });
  return (
    <Dialog open={open} onClose={onClose} size="xl" title="Template" description={`${template} — the example career-ops ships. Read-only; copy what you need.`} footer={<Button onClick={onClose}>Close</Button>}>
      {ref.isLoading ? <LoadingBlock /> : ref.error ? <Callout tone="danger">The template is not in this career-ops checkout.</Callout> : (
        <div className="h-[60vh] overflow-hidden rounded-lg border border-line">
          <CodeEditor value={ref.data?.content ?? ''} format={ref.data?.format ?? 'text'} readOnly height="60vh" />
        </div>
      )}
    </Dialog>
  );
}

export default function FileSettings() {
  const { id = '' } = useParams();
  const files = useFilesIndex();
  const doctor = useDoctor();
  const [templateOpen, setTemplateOpen] = useState(false);
  if (files.isLoading) return <LoadingBlock />;
  const file = files.data?.find((f) => f.id === id);
  if (!file) return <Callout tone="danger" title="Unknown file">There is no configuration file called "{id}".</Callout>;
  const flag = doctor.data?.unpersonalized.find((u) => u.path === file.path);
  return (
    <div>
      <PageHeader
        title={file.title}
        description={<>{file.description}{file.usedBy ? <> Used by: {file.usedBy}.</> : null}</>}
        actions={file.template ? <Button icon={<BookOpen className="size-4" />} onClick={() => setTemplateOpen(true)}>View template</Button> : undefined}
      />
      {flag && <Callout tone="warn" className="mb-3" title="This file is still the shipped template">{flag.reason}. Until you make it yours, {flag.impact}.</Callout>}
      <FileEditor key={file.path} path={file.path} fileId={file.id} missingHint={file.optional ? 'This file is optional. Create it when you want to use it.' : undefined} />
      {file.template && <TemplateDialog open={templateOpen} onClose={() => setTemplateOpen(false)} template={file.template} />}
    </div>
  );
}
