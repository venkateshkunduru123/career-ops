// CV and cover-letter templates: preview the shipped ones, make your own copy.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileEditor } from '../../components/file-editor.tsx';
import { useToast } from '../../components/toast.tsx';
import { Badge, Button, Callout, Card, ConfirmDialog, Dialog, ErrorBlock, Field, Input, LinkButton, LoadingBlock, Page } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { invalidateData } from '../../lib/queries.ts';
import { DocHeader, useTemplates } from './shared.tsx';
import type { TemplateInfo } from './types.ts';

export function TemplatesPage() {
  const list = useTemplates();
  const qc = useQueryClient();
  const toast = useToast();
  const [preview, setPreview] = useState<TemplateInfo | null>(null);
  const [copying, setCopying] = useState<TemplateInfo | null>(null);
  const [editing, setEditing] = useState<TemplateInfo | null>(null);
  const [removing, setRemoving] = useState<TemplateInfo | null>(null);
  const [name, setName] = useState('');

  const copy = async () => {
    try {
      await api.post('/documents/templates/copy', { file: copying!.file, name: name.trim() });
      toast.ok('Copied. Select it in Settings → Profile to use it.');
      setCopying(null);
      invalidateData(qc);
    } catch (err) {
      toast.error(err);
    }
  };
  const remove = async () => {
    try {
      await api.del('/files', { path: removing!.path });
      toast.ok('Template deleted');
      invalidateData(qc);
    } catch (err) {
      toast.error(err);
    }
    setRemoving(null);
  };

  return (
    <Page>
      <DocHeader title="CV templates" description="The layout your generated documents use. Shipped templates are read-only; make a copy to change one." actions={<LinkButton to="/settings/profile/cv">Choose the active template</LinkButton>} />
      {list.isLoading && <LoadingBlock />}
      {list.error && <ErrorBlock error={list.error} onRetry={() => void list.refetch()} />}
      {list.data?.problems.map((p) => <Callout key={p} tone="warn" className="mb-3">{p}</Callout>)}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.data?.templates.map((t) => {
          const active = (list.data!.selected[t.kind] ?? 'standard') === t.name;
          return (
            <Card key={`${t.layer}:${t.path}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold">{t.displayName}</span>
                <Badge>{t.kind === 'cv' ? 'CV' : 'Cover letter'}</Badge>
                {t.layer === 'user' && <Badge tone="violet">Yours</Badge>}
                {active && <Badge tone="ok">In use</Badge>}
              </div>
              <div className="mt-1 break-all font-mono text-[12px] text-muted">{t.path}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setPreview(t)}>Preview</Button>
                {t.layer === 'system' ? (
                  <Button size="sm" onClick={() => { setName(`my-${t.name}`); setCopying(t); }}>Make my copy</Button>
                ) : (
                  <>
                    <Button size="sm" onClick={() => setEditing(t)}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setRemoving(t)}>Delete</Button>
                  </>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <Dialog open={preview !== null} onClose={() => setPreview(null)} size="xl" title={preview?.displayName ?? ''} description="Shown with sample details where the template supports it.">
        {preview && <iframe title="Template preview" sandbox="" className="h-[65vh] w-full rounded-lg border border-line bg-white" src={`/api/documents/templates/preview?layer=${preview.layer}&file=${encodeURIComponent(preview.file)}&sample=1`} />}
      </Dialog>
      <Dialog open={copying !== null} onClose={() => setCopying(null)} size="sm" title="Make my own copy" footer={<><Button onClick={() => setCopying(null)}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={() => void copy()}>Copy</Button></>}>
        <Field label="Name" help="Lowercase letters, numbers and dashes."><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      </Dialog>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} size="xl" title={editing?.displayName ?? ''}>
        {editing && <FileEditor path={editing.path} height="60vh" />}
      </Dialog>
      <ConfirmDialog open={removing !== null} onClose={() => setRemoving(null)} onConfirm={() => void remove()} danger confirmLabel="Delete" title={`Delete ${removing?.displayName}?`}>
        If your profile selects this template, choose another one in Settings afterwards.
      </ConfirmDialog>
    </Page>
  );
}
