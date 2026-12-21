// Your writing samples, and links to the files that shape how drafts sound.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DataView } from '../../components/data-view.tsx';
import { FileViewer } from '../../components/file-viewer.tsx';
import { useToast } from '../../components/toast.tsx';
import { ToolPanel } from '../../components/tool-form.tsx';
import { Button, Card, CardHeader, ConfirmDialog, Dialog, EmptyState, ErrorBlock, LinkButton, LoadingBlock, Page } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { formatBytes, timeAgo } from '../../lib/format.ts';
import { invalidateData } from '../../lib/queries.ts';
import { DocHeader, UploadButton, useVoice } from './shared.tsx';

export function VoicePage() {
  const voice = useVoice();
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = async () => {
    try {
      await api.del('/files', { path: removing! });
      toast.ok('Sample deleted');
      invalidateData(qc);
    } catch (err) {
      toast.error(err);
    }
    setRemoving(null);
  };
  return (
    <Page>
      <DocHeader title="Voice & samples" description="Samples of your own writing, so drafts written for you sound like you." actions={<><LinkButton to="/settings/file/voice">Writing rules</LinkButton><LinkButton to="/settings/file/article-digest">Proof points</LinkButton></>} />
      {voice.isLoading && <LoadingBlock />}
      {voice.error && <ErrorBlock error={voice.error} onRetry={() => void voice.refetch()} />}
      <Card className="mb-4">
        <CardHeader title="Writing samples" actions={<UploadButton dir="writing-samples" accept=".md,.txt,.docx,.pdf">Upload</UploadButton>} />
        {voice.data?.samples.length === 0 && <EmptyState title="No samples yet">Upload an email or post you wrote yourself.</EmptyState>}
        {voice.data?.samples.map((s) => (
          <div key={s.path} className="flex items-center gap-3 border-b border-line py-2 last:border-b-0">
            <button type="button" className="min-w-0 flex-1 truncate text-left font-mono text-[13px] hover:text-accent" onClick={() => setOpen(s.path)}>{s.name}</button>
            <span className="text-[12.5px] text-muted">{formatBytes(s.size)} · {timeAgo(s.mtime)}</span>
            <Button size="sm" variant="ghost" onClick={() => setRemoving(s.path)}>Delete</Button>
          </div>
        ))}
      </Card>
      <div className="mb-4"><ToolPanel id="writing-profile" onDone={() => invalidateData(qc)} /></div>
      {voice.data?.profile && (
        <Card><CardHeader title="Your measured writing habits" description={voice.data.stale ? 'Samples changed since this was measured. Run the tool again.' : undefined} /><DataView data={voice.data.profile} /></Card>
      )}
      <Dialog open={open !== null} onClose={() => setOpen(null)} size="xl" title={open ?? ''}>{open && <FileViewer path={open} height="55vh" />}</Dialog>
      <ConfirmDialog open={removing !== null} onClose={() => setRemoving(null)} onConfirm={() => void remove()} danger confirmLabel="Delete" title="Delete this sample?">{removing}</ConfirmDialog>
    </Page>
  );
}
